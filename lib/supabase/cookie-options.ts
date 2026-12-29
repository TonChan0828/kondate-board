/**
 * 既定では画面の JavaScript からも読める Cookie になる。今はサーバーだけが使うので、
 * 画面に悪意のある処理が紛れ込んでも、ログインの情報を盗めないようにする。
 */
export const sessionCookieOptions = {
  httpOnly: true,
  // 設定を忘れたときは、安全な側に倒す
  secure: !process.env.APP_ORIGIN?.startsWith("http://"),
  sameSite: "lax",
} as const;
