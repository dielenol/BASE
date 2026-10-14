import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "BASE",
    short_name: "BASE",
    description: "할 일과 일정, 가계와 기록을 모아 두는 개인 공간",
    start_url: "/today",
    display: "standalone",
    background_color: "#f7f7f5",
    theme_color: "#141414",
    lang: "ko-KR",
    categories: ["productivity", "lifestyle", "finance"],
    icons: [
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icon.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
  };
}
