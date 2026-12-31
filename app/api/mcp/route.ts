import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { OAuthError, OAuthErrorCode, type AuthInfo } from "@modelcontextprotocol/server";
import { verifyAiToken } from "@/lib/auth/oauth-token";
import { appOrigin, MCP_PATH } from "@/lib/config";
import { logFailure } from "@/lib/log";
import { registerTools } from "./tools";

let handler: ((request: Request) => Promise<Response>) | undefined;

function handle(request: Request): Promise<Response> {
  handler ??= withMcpAuth(
    createMcpHandler(registerTools, {
      // 途中で変わる操作はない。変更の通知を許すと、つないだままの接続が関数の実行時間を使い続ける
      maxSubscriptions: 0,
      serverInfo: { name: "kondate-board", version: "1.0.0" },
      instructions:
        "家族の献立を読み、献立を提案する。提案は本人が画面で確認するまで登録されない。日付は日本時間。",
    }),
    authenticate,
    {
      required: true,
      resourceUrl: appOrigin(),
      resourceMetadataPath: `/.well-known/oauth-protected-resource${MCP_PATH}`,
    },
  );
  return handler(request);
}

async function authenticate(_: Request, token?: string): Promise<AuthInfo | undefined> {
  if (!token) return undefined;
  try {
    const verified = await verifyAiToken(token);
    if (!verified) return undefined;
    const { userId, clientId, expiresAt } = verified;
    return { token, clientId, scopes: [], expiresAt, extra: { userId } };
  } catch (error) {
    // そのまま投げると「無効なトークン」として返り、AI が不要なログインをやり直す
    logFailure("mcp: token verification", error);
    throw new OAuthError(OAuthErrorCode.ServerError, "いまログインを確かめられません。");
  }
}

export { handle as GET, handle as POST, handle as DELETE };
