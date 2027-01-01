import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import tls from "node:tls";
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from "vitest";
import { connect } from "./connect";

const servers: net.Server[] = [];
const sockets = new Set<net.Socket>();

/** 接続を受ける、偽の DB。127.0.0.1 は「ローカル」扱いになるので、別の名前で呼べるポートを返す。 */
async function listen(onConnection: (socket: net.Socket) => void): Promise<number> {
  const server = net.createServer((socket) => {
    sockets.add(socket);
    socket.on("error", () => {});
    onConnection(socket);
  });
  servers.push(server);
  await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
  return (server.address() as net.AddressInfo).port;
}

afterEach(() => {
  for (const socket of sockets) socket.destroy();
  for (const server of servers.splice(0)) server.close();
  sockets.clear();
});

const failure = (work: Promise<unknown>) =>
  work.then(
    () => ({ code: "成功した" }),
    (error: { code?: string }) => ({ code: error.code }),
  );

describe("DB が応答しなくなったとき", () => {
  it("待ち続けずに、時間切れとして失敗する", async () => {
    const real = new URL(process.env.DATABASE_URL!);
    let muted = false;
    const port = await listen((socket) => {
      const upstream = net.connect(Number(real.port), real.hostname);
      sockets.add(upstream);
      upstream.on("error", () => {});
      upstream.on("data", (chunk) => void (muted || socket.write(chunk)));
      socket.on("data", (chunk) => void (muted || upstream.write(chunk)));
    });
    const url = new URL(real);
    url.port = String(port);
    const sql = connect(url.href, undefined, { query_timeout: 0.3, cancel_timeout: 0.3 });
    await sql`select 1`;

    muted = true;
    expect(await failure(sql`select 1`.execute())).toEqual({ code: "QUERY_TIMEOUT" });
    await sql.end({ timeout: 0 });
  });

  it("つながらない失敗を、混雑と取り違えずに記録できる", async () => {
    const port = await listen(() => {});
    const url = new URL(process.env.DATABASE_URL!);
    url.port = String(port);
    const sql = connect(url.href);
    expect(await failure(sql.begin((tx) => tx`select 1`))).toEqual({ code: "CONNECT_TIMEOUT" });
    await sql.end({ timeout: 0 });
  });

  it("接続がすべてふさがっていたら、空くまで待ち続けずに失敗する", async () => {
    const sql = connect(process.env.DATABASE_URL!, undefined, { max: 1, queue_timeout: 0.2 });
    // 最初の接続が 0.2 秒を超えると、ふさぐ側が先に時間切れになる。つながってから始める
    await vi.waitFor(async () => void (await sql`select 1`), { timeout: 5_000 });
    let release = () => {};
    let holding: Promise<unknown> = Promise.resolve();
    await new Promise<void>((started) => {
      holding = sql.begin(async () => {
        started();
        await new Promise<void>((done) => (release = done));
      });
    });

    const waiting = sql.begin((tx) => tx`select 1`);
    expect(await failure(waiting)).toEqual({ code: "QUEUE_TIMEOUT" });
    release();
    await holding;
    await sql.end();
  });

  it("上限を決めずに接続することはない", async () => {
    const sql = connect(process.env.DATABASE_URL!);
    const { query_timeout, cancel_timeout, queue_timeout } = sql.options;
    expect(queue_timeout).toBeGreaterThan(0);
    expect(queue_timeout).toBeLessThanOrEqual(5);
    expect(query_timeout).toBeGreaterThan(0);
    // 黙った DB では、時間切れのあと、取り消しの返事を待つ時間も加わる
    expect(query_timeout + cancel_timeout).toBeLessThanOrEqual(10);
    // 応答を待たずに次を送ると、本番のプーラーの版によっては返事が来なくなる
    expect(sql.options.max_pipeline).toBe(1);
    await sql.end();
  });
});

describe("ローカル以外の DB につなぐとき", () => {
  let folder: string;
  let trusted: { ca: string; key: string; cert: string };
  let forged: { key: string; cert: string };

  /** localtest.example という名前のサーバー証明書を、専用の認証局から出す。 */
  function issue(name: string) {
    const path = (file: string) => join(folder, `${name}-${file}`);
    const openssl = (...args: string[]) => execFileSync("openssl", args, { stdio: "pipe" });
    const newKey = ["-newkey", "rsa:2048", "-nodes"];
    openssl(
      ...["req", "-x509", ...newKey, "-days", "1", "-subj", `/CN=${name}`],
      ...["-keyout", path("ca.key"), "-out", path("ca.pem")],
    );
    openssl(
      ...["req", ...newKey, "-subj", "/CN=localtest.example"],
      ...["-keyout", path("key.pem"), "-out", path("csr.pem")],
    );
    execFileSync("sh", ["-c", `printf 'subjectAltName=DNS:localtest.example' > '${path("ext")}'`]);
    openssl(
      ...["x509", "-req", "-days", "1", "-in", path("csr.pem"), "-extfile", path("ext")],
      ...["-CA", path("ca.pem"), "-CAkey", path("ca.key"), "-CAcreateserial"],
      ...["-out", path("cert.pem")],
    );
    const read = (file: string) => readFileSync(path(file), "utf8");
    return { ca: read("ca.pem"), key: read("key.pem"), cert: read("cert.pem") };
  }

  beforeAll(() => {
    folder = mkdtempSync(join(tmpdir(), "kondate-tls-"));
    trusted = issue("trusted");
    forged = issue("forged");
  });
  afterAll(() => rmSync(folder, { recursive: true, force: true }));

  /** 暗号化した通信が始まり、アプリが名乗りを送ってきたら「届いた」とみなす。 */
  async function received(identity: { key: string; cert: string }, hostname: string) {
    let greeted = false;
    const port = await listen((socket) => {
      socket.once("data", () => {
        socket.write("S");
        const secure = new tls.TLSSocket(socket, { isServer: true, ...identity });
        secure.on("error", () => {});
        secure.once("data", () => {
          greeted = true;
          secure.destroy();
        });
      });
    });
    const sql = connect(`postgres://app:himitsu@${hostname}:${port}/postgres`, trusted.ca, {
      connect_timeout: 2,
      socket: async () => {
        const socket = net.connect(port, "127.0.0.1");
        await new Promise((done) => socket.once("connect", done));
        return socket;
      },
    });
    await failure(sql`select 1`.execute());
    await sql.end({ timeout: 0 });
    return greeted;
  }

  it("信頼する認証局の証明書なら、つなぐ", async () => {
    expect(await received(trusted, "localtest.example")).toBe(true);
  });

  it("別の認証局が出した証明書なら、何も送らずにやめる", async () => {
    expect(await received(forged, "localtest.example")).toBe(false);
  });

  it("別の名前の証明書なら、何も送らずにやめる", async () => {
    expect(await received(trusted, "db.example")).toBe(false);
  });

  it("認証局の証明書を設定していなければ、つなぐ前に知らせる", () => {
    expect(() => connect("postgres://app:himitsu@db.example:6543/postgres")).toThrow(
      "DATABASE_CA_CERT",
    );
  });
});
