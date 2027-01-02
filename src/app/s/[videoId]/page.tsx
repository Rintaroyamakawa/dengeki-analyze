import { Suspense } from 'react';
import type { Metadata } from 'next';
import Link from 'next/link';
import { notFound } from 'next/navigation';
import { loadArchiveDetailServer } from '@/lib/archives.server';
import { formatSecondsToTimestamp } from '@/lib/format';
import { isValidVideoId } from '@/lib/localGuard';
import ShareRedirectClient from './ShareRedirectClient';

type SharePageProps = {
  params: Promise<{ videoId: string }>;
  searchParams: Promise<{ t?: string | string[] }>;
};

function parseStartSeconds(raw: string | string[] | undefined): number {
  const first = Array.isArray(raw) ? raw[0] : raw;
  if (!first) return 0;
  const parsed = Number.parseInt(first.trim(), 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
}

function resolveShareInfo(videoId: string, startSeconds: number) {
  if (!isValidVideoId(videoId)) return null;
  const detail = loadArchiveDetailServer(videoId);
  if (!detail) return null;

  const formattedTime = formatSecondsToTimestamp(startSeconds);
  const matchedTs =
    startSeconds > 0
      ? detail.timestamps.find(
          (ts) => Math.abs((ts.seconds ?? 0) - startSeconds) <= 3
        ) ?? null
      : null;

  const sceneLabel = matchedTs?.label || (startSeconds > 0 ? `${formattedTime} の見どころ` : '');
  const ogTitle = sceneLabel
    ? `⚡ 【${formattedTime}】${sceneLabel}｜ニコすこ！`
    : `⚡ ${detail.title}｜ニコすこ！`;
  const ogDescription = sceneLabel
    ? `配信：${detail.title}｜電撃ニコ 見どころアーカイブ解析所`
    : '電撃ニコの配信アーカイブから盛り上がりグラフと名場面をすぐ再生！';

  const targetUrl =
    startSeconds > 0
      ? `/?v=${encodeURIComponent(videoId)}&t=${startSeconds}`
      : `/?v=${encodeURIComponent(videoId)}`;

  return {
    detail,
    formattedTime,
    sceneLabel,
    ogTitle,
    ogDescription,
    targetUrl,
    thumbUrl: `https://i.ytimg.com/vi/${videoId}/hqdefault.jpg`,
  };
}

export async function generateMetadata({
  params,
  searchParams,
}: SharePageProps): Promise<Metadata> {
  const { videoId } = await params;
  const sp = await searchParams;
  const startSeconds = parseStartSeconds(sp?.t);
  const info = resolveShareInfo(videoId, startSeconds);

  if (!info) {
    return {
      title: '見どころが見つかりませんでした｜ニコすこ！',
      robots: { index: false, follow: false },
    };
  }

  return {
    title: info.ogTitle,
    description: info.ogDescription,
    robots: { index: false, follow: true },
    openGraph: {
      type: 'website',
      locale: 'ja_JP',
      siteName: 'ニコすこ！｜電撃ニコ 見どころアーカイブ解析所',
      title: info.ogTitle,
      description: info.ogDescription,
      images: [
        {
          url: info.thumbUrl,
          width: 480,
          height: 360,
          alt: info.detail.title,
        },
      ],
    },
    twitter: {
      card: 'summary_large_image',
      title: info.ogTitle,
      description: info.ogDescription,
      images: [info.thumbUrl],
    },
  };
}

async function ShareClipContent({ params, searchParams }: SharePageProps) {
  const { videoId } = await params;
  const sp = await searchParams;
  const startSeconds = parseStartSeconds(sp?.t);
  const info = resolveShareInfo(videoId, startSeconds);

  if (!info) {
    notFound();
  }

  return (
    <main className="nico-page-bg min-h-screen bg-nico-base text-nico-navy flex items-center justify-center p-4">
      <ShareRedirectClient targetUrl={info.targetUrl} />
      <div className="nico-panel bg-nico-base border border-nico-navy/15 rounded-2xl max-w-md w-full p-6 text-center space-y-4 shadow-sm">
        <div className="aspect-video w-full rounded-xl overflow-hidden bg-nico-navy border border-nico-navy/15 relative">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={info.thumbUrl}
            alt={info.detail.title}
            width={480}
            height={360}
            className="w-full h-full object-cover"
          />
          {startSeconds > 0 && (
            <span className="absolute bottom-2 right-2 bg-nico-navy/90 text-white font-mono tabular-nums text-xs font-bold px-2 py-0.5 rounded">
              {info.formattedTime}
            </span>
          )}
        </div>

        <div className="space-y-1">
          {info.sceneLabel && (
            <h1 className="font-heading font-normal text-lg text-nico-navy leading-snug">
              {info.sceneLabel}
            </h1>
          )}
          <p className="text-xs text-nico-navy/70 line-clamp-2">{info.detail.title}</p>
        </div>

        <p className="text-xs text-nico-navy/60">見どころプレイヤーを開いています...</p>

        <Link
          href={info.targetUrl}
          className="nico-btn-cta inline-flex items-center justify-center gap-1.5 bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-sm px-5 py-2.5 rounded-xl"
        >
          <span aria-hidden="true">▶</span>
          <span>今すぐ再生する</span>
        </Link>
      </div>
    </main>
  );
}

export default function ShareClipPage({ params, searchParams }: SharePageProps) {
  return (
    <Suspense
      fallback={
        <main className="nico-page-bg min-h-screen bg-nico-base text-nico-navy flex items-center justify-center p-4">
          <div className="text-sm font-bold text-nico-navy/70">
            見どころプレイヤーを開いています...
          </div>
        </main>
      }
    >
      <ShareClipContent params={params} searchParams={searchParams} />
    </Suspense>
  );
}
