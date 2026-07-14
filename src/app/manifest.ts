import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Life OS",
    short_name: "Life OS",
    description: "작업, 가족 일정, 가계와 지식을 한곳에서 운영하는 개인 Life OS",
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
