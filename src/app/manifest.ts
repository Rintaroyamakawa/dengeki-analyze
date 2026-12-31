import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ニコすこ！⚡｜電撃ニコ 見どころアーカイブ解析所",
    short_name: "ニコすこ！",
    description:
      "電撃ニコ（ぽけぶい）の配信アーカイブから見どころ・チャット熱量・タイムスタンプを一覧で探せる非公式ファンサイト",
    start_url: "/",
    display: "standalone",
    background_color: "#FFFFFF",
    theme_color: "#F2D47E",
    icons: [
      {
        src: "/icon-48.png?v=5",
        sizes: "48x48",
        type: "image/png",
      },
      {
        src: "/icon-192.png?v=5",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icon-512.png?v=5",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
