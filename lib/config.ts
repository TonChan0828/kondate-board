function required(name: string, value: string | undefined): string {
  if (!value) throw new Error(`${name} is not set`);
  return value;
}

// NEXT_PUBLIC_ の値はビルド時に置き換わるため、変数名を組み立てずにそのまま書く
export const supabaseUrl = () =>
  required("NEXT_PUBLIC_SUPABASE_URL", process.env.NEXT_PUBLIC_SUPABASE_URL);
export const supabasePublishableKey = () =>
  required(
    "NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY",
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY,
  );
export const appOrigin = () => required("APP_ORIGIN", process.env.APP_ORIGIN);

export const MCP_PATH = "/api/mcp";
export const tokenIssuer = () => `${supabaseUrl()}/auth/v1`;
