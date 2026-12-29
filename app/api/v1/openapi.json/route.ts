import { appOrigin } from "@/lib/config";
import { openApiDocument } from "@/lib/http/openapi";

export function GET(): Response {
  // どのサイトの AI からも読めるようにする。秘密の値は含まない
  return Response.json(openApiDocument(appOrigin()), {
    headers: { "Access-Control-Allow-Origin": "*" },
  });
}
