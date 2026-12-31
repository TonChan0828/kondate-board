import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "献立ボード",
  description: "家族で共有する献立アプリ",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="ja">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
