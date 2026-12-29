import { metadataCorsOptionsRequestHandler, protectedResourceHandler } from "mcp-handler";
import { appOrigin, MCP_PATH, tokenIssuer } from "@/lib/config";

type Context = { params: Promise<{ path?: string[] }> };

/** AI がログイン先を見つけるための情報。MCP のパスを末尾に付けて探しに来る AI もある。 */
export async function GET(request: Request, { params }: Context): Promise<Response> {
  const { path } = await params;
  if (path && `/${path.join("/")}` !== MCP_PATH) return new Response(null, { status: 404 });
  return protectedResourceHandler({
    authServerUrls: [tokenIssuer()],
    resourceUrl: `${appOrigin()}${MCP_PATH}`,
  })(request);
}

export const OPTIONS = metadataCorsOptionsRequestHandler();
