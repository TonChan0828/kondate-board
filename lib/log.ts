import { ConfigError } from "./config";

const FRAMES = 3;

/** 失敗の文言は残さない。接続文字列や、送られてきた内容が含まれることがある。 */
export function logFailure(where: string, error: unknown, level: "error" | "warn" = "error"): void {
  console[level](`failed: ${where}`, {
    name: error instanceof Error ? error.name : typeof error,
    code: read(error, "code"),
    status: read(error, "status"),
    ...(error instanceof ConfigError && { detail: error.message }),
    ...(error instanceof Error && { at: framesOf(error) }),
  });
}

function read(error: unknown, field: "code" | "status"): string | number | undefined {
  if (typeof error !== "object" || error === null || !(field in error)) return undefined;
  const value = (error as Record<string, unknown>)[field];
  return typeof value === "string" || typeof value === "number" ? value : undefined;
}

function framesOf({ stack = "", message }: Error): string {
  // stack の先頭には文言がそのまま入る。複数行のこともあるので、行の形だけでは見分けられない
  const frames = stack.slice(stack.indexOf(message) + message.length);
  return frames
    .split("\n")
    .filter((line) => line.startsWith("    at "))
    .slice(0, FRAMES)
    .map((line) => line.trim())
    .join(" < ");
}
