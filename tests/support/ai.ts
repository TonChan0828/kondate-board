import {
  Client,
  StreamableHTTPClientTransport,
  UnauthorizedError,
  type OAuthClientProvider,
} from "@modelcontextprotocol/client";
import type { SupabaseClient } from "@supabase/supabase-js";
import { adminDb } from "./admin-db";

export const AI_NAME = "テスト用のAI";
export const CALLBACK = "https://ai.example.test/callback";

type Registered = NonNullable<Awaited<ReturnType<OAuthClientProvider["clientInformation"]>>>;
type Tokens = NonNullable<Awaited<ReturnType<OAuthClientProvider["tokens"]>>>;

/** AI が示したログイン先で本人が許可し、AI に渡る認可コードを返す。 */
type Approve = (authorizationUrl: URL) => Promise<string>;

/** 画面を通さずに、本人として許可する。 */
export function approveAs(user: SupabaseClient): Approve {
  return async (authorizationUrl) => {
    const response = await fetch(authorizationUrl, { redirect: "manual" });
    const consent = new URL(response.headers.get("location") ?? "", authorizationUrl);
    const authorizationId = consent.searchParams.get("authorization_id");
    if (!authorizationId) throw new Error(`許可画面に進めません: ${response.status} ${consent}`);

    // 本物の許可画面と同じく、内容を取り出してから承認する
    await user.auth.oauth.getAuthorizationDetails(authorizationId);
    const { data, error } = await user.auth.oauth.approveAuthorization(authorizationId, {
      skipBrowserRedirect: true,
    });
    if (error) throw error;
    return codeIn(data.redirect_url);
  };
}

export function codeIn(redirectUrl: string): string {
  const code = new URL(redirectUrl).searchParams.get("code");
  if (!code) throw new Error("承認しましたが、認可コードがありません");
  return code;
}

/**
 * 本物の AI の代わり。MCP の URL だけを知っている状態から、ログイン先の探索、自動登録、
 * 本人の承認、トークンの取得までを、実際の手順どおりに行う。
 */
export class TestAi {
  #registered: Registered | undefined;
  #tokens: Tokens | undefined;
  #verifier = "";
  #authorizationUrl: URL | undefined;
  #client: Client | undefined;

  readonly #provider: OAuthClientProvider;

  constructor(callback: string = CALLBACK) {
    this.#provider = {
      redirectUrl: callback,
      clientMetadata: {
        client_name: AI_NAME,
        redirect_uris: [callback],
        grant_types: ["authorization_code", "refresh_token"],
        response_types: ["code"],
        token_endpoint_auth_method: "none",
      },
      clientInformation: () => this.#registered,
      saveClientInformation: (information) => void (this.#registered = information),
      tokens: () => this.#tokens,
      saveTokens: (tokens) => void (this.#tokens = tokens),
      redirectToAuthorization: (url) => void (this.#authorizationUrl = url),
      saveCodeVerifier: (verifier) => void (this.#verifier = verifier),
      codeVerifier: () => this.#verifier,
    };
  }

  get accessToken(): string {
    if (!this.#tokens) throw new Error("まだつながっていません");
    return this.#tokens.access_token;
  }

  get clientId(): string {
    if (!this.#registered) throw new Error("まだ登録していません");
    return this.#registered.client_id;
  }

  /** viaFetch を渡すと、サーバーを起動せずに入口の処理を直接呼べる。 */
  async connect(mcpUrl: string, approve: Approve, viaFetch?: typeof fetch): Promise<void> {
    const transport = () =>
      new StreamableHTTPClientTransport(new URL(mcpUrl), {
        authProvider: this.#provider,
        fetch: viaFetch,
      });
    const first = transport();
    try {
      await new Client({ name: "test-ai", version: "1.0.0" }).connect(first);
      throw new Error("ログインしていないのに、つながりました");
    } catch (error) {
      if (!(error instanceof UnauthorizedError)) throw error;
    }
    await first.finishAuth(await approve(this.#authorizationUrl!));

    this.#client = new Client({ name: "test-ai", version: "1.0.0" });
    await this.#client.connect(transport());
  }

  callTool(name: string, args: Record<string, unknown>) {
    if (!this.#client) throw new Error("まだつながっていません");
    return this.#client.callTool({ name, arguments: args });
  }

  /** 受け取ったトークンを忘れる。登録した名前と番号は残る。 */
  async forgetTokens(): Promise<void> {
    await this.#client?.close();
    this.#tokens = undefined;
  }

  listTools() {
    if (!this.#client) throw new Error("まだつながっていません");
    return this.#client.listTools();
  }

  async close(): Promise<void> {
    await this.#client?.close();
    if (this.#registered) {
      await adminDb`delete from auth.oauth_clients where id = ${this.#registered.client_id}::uuid`;
    }
  }
}
