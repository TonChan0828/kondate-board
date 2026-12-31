import net from "node:net";
import { createServerClient } from "@supabase/ssr";
import { afterEach, describe, expect, it } from "vitest";
import { sessionClientOptions } from "./options";

const servers: net.Server[] = [];
afterEach(() => servers.splice(0).forEach((server) => server.close()));

describe("認証サーバーが応答しなくなったとき", () => {
  it("待ち続けずに、あとで試せる失敗として終わる", async () => {
    const sockets: net.Socket[] = [];
    const server = net.createServer((socket) => void sockets.push(socket));
    servers.push(server);
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const { port } = server.address() as net.AddressInfo;

    const { auth } = createServerClient(`http://127.0.0.1:${port}`, "sb_publishable_test", {
      ...sessionClientOptions(200),
      cookies: { getAll: () => [], setAll: () => {} },
    });
    const { error } = await auth.getUser("header.payload.signature");
    expect(error).toMatchObject({ name: "AuthRetryableFetchError", status: 0 });
    for (const socket of sockets) socket.destroy();
  });
});
