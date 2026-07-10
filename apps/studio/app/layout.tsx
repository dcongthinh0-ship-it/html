import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "外网热门内容横版全动画解读智能体",
  description: "Local-first animated explainer video automation studio."
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="zh-CN">
      <body>{children}</body>
    </html>
  );
}
