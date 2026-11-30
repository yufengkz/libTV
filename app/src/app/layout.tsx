import type { Metadata, Viewport } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "StudioTV - 专业视频创作工具",
  description: "无限画布 + 节点式工作流，一站式完成剧本分镜、图片生成、视频生成、3D-BOX导演台、音频配乐与智能剪辑",
  icons: {
    icon: "/favicon.ico",
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  themeColor: "#141414",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="zh" className="dark">
      <body className="bg-[#141414] text-[#f7f7f7] antialiased selection:bg-[#04caf6]/30 selection:text-white">
        {children}
      </body>
    </html>
  );
}
