import type { Metadata } from "next";
import { DotGothic16, Geist, Geist_Mono, Noto_Sans_JP } from "next/font/google";
import localFont from "next/font/local";
import "./globals.css";
import { ThemeSync } from "./ThemeSync";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
  display: "swap",
});

const notoSansJp = Noto_Sans_JP({
  variable: "--font-noto-sans-jp",
  subsets: ["latin"],
  weight: ["400", "500", "700"],
  display: "swap",
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
  display: "swap",
});

const keifont = localFont({
  src: "./fonts/keifont.woff2",
  variable: "--font-keifont",
  weight: "400",
  style: "normal",
  display: "swap",
  preload: false,
  fallback: ["Hiragino Maru Gothic ProN", "Yu Gothic UI", "sans-serif"],
});

const dotGothic16 = DotGothic16({
  variable: "--font-dotgothic",
  subsets: ["latin"],
  weight: "400",
  display: "swap",
  preload: false,
});

const SITE_URL = "https://dengeki-analyze-bn51.vercel.app";
const SITE_TITLE = "ニコすこ！⚡｜電撃ニコ 見どころアーカイブ解析所";
const SITE_DESCRIPTION =
  "電撃ニコ（ぽけぶい）の配信アーカイブから見どころ・チャット熱量・タイムスタンプを一覧で探せる非公式ファンサイト「ニコすこ！」です。";

const THEME_INIT_SCRIPT = `
(() => {
  try {
    const raw = window.localStorage.getItem("nicosuko_site_settings_v1");
    let mode = "system";
    let vision = "standard";
    let uiStyle = "normal";
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && (parsed.themeMode === "light" || parsed.themeMode === "dark" || parsed.themeMode === "system")) {
        mode = parsed.themeMode;
      }
      if (parsed && (parsed.colorVision === "standard" || parsed.colorVision === "mild" || parsed.colorVision === "strong")) {
        vision = parsed.colorVision;
      } else if (parsed && parsed.colorVision === "cud") {
        vision = "strong";
      }
      if (parsed && (parsed.uiStyle === "normal" || parsed.uiStyle === "famicom" || parsed.uiStyle === "hyperpop" || parsed.uiStyle === "contemporary" || parsed.uiStyle === "guidebook")) {
        uiStyle = parsed.uiStyle;
      }
    }
    const prefersDark = window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const isDark = mode === "dark" || (mode === "system" && prefersDark);
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.classList.toggle("cud-mode", vision !== "standard");
    root.dataset.theme = isDark ? "dark" : "light";
    root.dataset.themeMode = mode;
    root.dataset.colorVision = vision;
    root.dataset.uiStyle = uiStyle;
    root.style.colorScheme = isDark ? "dark" : "light";
    const favHref = isDark ? "/icon-48-darkbg.png?v=4" : "/icon-48-yellow.png?v=4";
    let link = document.getElementById("nico-dynamic-favicon");
    if (!link) {
      link = document.createElement("link");
      link.id = "nico-dynamic-favicon";
      link.rel = "icon";
      link.type = "image/png";
      link.sizes = "48x48";
      document.head.appendChild(link);
    }
    link.href = favHref;
  } catch (_) {}
})();
`;

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: SITE_TITLE,
    template: "%s｜ニコすこ！⚡",
  },
  description: SITE_DESCRIPTION,
  keywords: [
    "ニコすこ",
    "電撃ニコ",
    "ぽけぶい",
    "見どころ",
    "アーカイブ",
    "タイムスタンプ",
    "切り抜き",
    "VTuber",
  ],
  icons: {
    icon: [
      { url: "/favicon.ico?v=4", sizes: "any" },
      {
        url: "/icon-48-yellow.png?v=4",
        sizes: "48x48",
        type: "image/png",
        media: "(prefers-color-scheme: light)",
      },
      {
        url: "/icon-48-darkbg.png?v=4",
        sizes: "48x48",
        type: "image/png",
        media: "(prefers-color-scheme: dark)",
      },
    ],
    apple: [
      { url: "/apple-touch-icon.png?v=4", sizes: "180x180", type: "image/png" },
    ],
  },
  alternates: {
    canonical: SITE_URL,
  },
  robots: {
    index: true,
    follow: true,
    googleBot: {
      index: true,
      follow: true,
      "max-snippet": -1,
      "max-image-preview": "large",
    },
  },
  openGraph: {
    type: "website",
    url: SITE_URL,
    siteName: "ニコすこ！⚡",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    locale: "ja_JP",
    images: [
      {
        url: "/og-image.png",
        width: 1200,
        height: 630,
        type: "image/png",
        alt: "ニコすこ！⚡ 電撃ニコ 見どころアーカイブ解析所",
      },
    ],
  },
  twitter: {
    card: "summary_large_image",
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    images: ["/og-image.png"],
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  const jsonLd = {
    "@context": "https://schema.org",
    "@type": "WebSite",
    name: "ニコすこ！⚡｜電撃ニコ 見どころアーカイブ解析所",
    alternateName: ["ニコすこ", "電撃ニコ 見どころアーカイブ解析所"],
    url: SITE_URL,
    description: SITE_DESCRIPTION,
    image: `${SITE_URL}/og-image.png`,
    publisher: {
      "@type": "Organization",
      name: "ニコすこ！⚡",
      logo: {
        "@type": "ImageObject",
        url: `${SITE_URL}/icon-512.png`,
      },
    },
    inLanguage: "ja",
  };

  return (
    <html
      lang="ja"
      suppressHydrationWarning
      className={`${geistSans.variable} ${notoSansJp.variable} ${geistMono.variable} ${keifont.variable} ${dotGothic16.variable} h-full antialiased`}
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: THEME_INIT_SCRIPT }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeSync />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }}
        />
        {children}
      </body>
    </html>
  );
}