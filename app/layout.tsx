import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "EchoRealm",
  description: "EchoRealm 中文角色猜谜与聊天室游戏",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
