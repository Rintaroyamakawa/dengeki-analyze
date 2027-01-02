'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { useModalA11y } from '@/lib/useModalA11y';
import type { MyBookmark } from '@/types/archive';

type CardThemeId = 'cream' | 'honey' | 'navy';

type OshiThreeCardModalProps = {
  isOpen: boolean;
  bookmarks: MyBookmark[];
  initialSelectedIds?: string[];
  onClose: () => void;
};

type ThemePalette = {
  id: CardThemeId;
  label: string;
  bg: string;
  dot: string;
  frame: string;
  cardBg: string;
  cardBorder: string;
  titleColor: string;
  textColor: string;
  subTextColor: string;
  badgeBg: string;
  badgeText: string;
  accentBar: string;
  footerBg: string;
  footerText: string;
};

const CARD_THEMES: Record<CardThemeId, ThemePalette> = {
  cream: {
    id: 'cream',
    label: 'クリーム標準',
    bg: '#F8F2E4',
    dot: 'rgba(53, 44, 78, 0.08)',
    frame: '#352C4E',
    cardBg: '#FFFFFF',
    cardBorder: 'rgba(53, 44, 78, 0.22)',
    titleColor: '#352C4E',
    textColor: '#352C4E',
    subTextColor: 'rgba(53, 44, 78, 0.68)',
    badgeBg: '#F2D47E',
    badgeText: '#352C4E',
    accentBar: '#FF7C60',
    footerBg: '#352C4E',
    footerText: '#F8F2E4',
  },
  honey: {
    id: 'honey',
    label: 'ハニーポップ',
    bg: '#F2D47E',
    dot: 'rgba(53, 44, 78, 0.1)',
    frame: '#352C4E',
    cardBg: '#FFFDF7',
    cardBorder: '#352C4E',
    titleColor: '#352C4E',
    textColor: '#352C4E',
    subTextColor: 'rgba(53, 44, 78, 0.72)',
    badgeBg: '#FF7C60',
    badgeText: '#FFFFFF',
    accentBar: '#1E6D85',
    footerBg: '#352C4E',
    footerText: '#F2D47E',
  },
  navy: {
    id: 'navy',
    label: 'ナイトネイビー',
    bg: '#252031',
    dot: 'rgba(242, 212, 126, 0.1)',
    frame: '#F2D47E',
    cardBg: '#312A42',
    cardBorder: 'rgba(242, 212, 126, 0.4)',
    titleColor: '#F2D47E',
    textColor: '#F6F3FA',
    subTextColor: '#C8BFE0',
    badgeBg: '#F2D47E',
    badgeText: '#352C4E',
    accentBar: '#FF7C60',
    footerBg: '#191423',
    footerText: '#F2D47E',
  },
};

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function truncateCanvasText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let cut = text;
  while (cut.length > 1 && ctx.measureText(`${cut}…`).width > maxWidth) {
    cut = cut.slice(0, -1);
  }
  return `${cut}…`;
}

function loadImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = src;
  });
}

export default function OshiThreeCardModal({
  isOpen,
  bookmarks,
  initialSelectedIds = [],
  onClose,
}: OshiThreeCardModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  const [selectedIds, setSelectedIds] = useState<string[]>(() => {
    const validInit = initialSelectedIds.filter((id) =>
      bookmarks.some((b) => b.id === id)
    );
    if (validInit.length > 0) return validInit.slice(0, 3);
    return bookmarks.slice(0, 3).map((b) => b.id);
  });
  const [authorName, setAuthorName] = useState('');
  const [themeId, setThemeId] = useState<CardThemeId>('cream');
  const [statusNotice, setStatusNotice] = useState('');
  const [isExporting, setIsExporting] = useState(false);

  useModalA11y(isOpen, modalRef, onClose);

  const selectedClips = useMemo(() => {
    const map = new Map(bookmarks.map((b) => [b.id, b]));
    return selectedIds
      .map((id) => map.get(id))
      .filter((b): b is MyBookmark => Boolean(b));
  }, [bookmarks, selectedIds]);

  const cardHeadline = authorName.trim()
    ? `${authorName.trim()} の推しニコ${selectedClips.length}選！`
    : `わたしの推しニコ${selectedClips.length || 3}選！`;

  // 手描きステッカー＋公式フォントで 1200x675 PNG をリアルタイム描画（完全クライアント側・規約100%安全）
  useEffect(() => {
    if (!isOpen) return;
    let cancelled = false;

    const renderCard = async () => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;

      if (typeof document !== 'undefined' && document.fonts?.ready) {
        await document.fonts.ready.catch(() => {});
      }
      const [boltImg, bearImg, stampImg] = await Promise.all([
        loadImage('/decor/bolt-happy.png'),
        loadImage('/decor/bear-hat.png'),
        loadImage('/lottie/nicosuko_bookmark_on_picture.png'),
      ]);
      if (cancelled) return;

      const W = 1200;
      const H = 675;
      canvas.width = W;
      canvas.height = H;

      const palette = CARD_THEMES[themeId];
      const headingFont =
        getComputedStyle(document.documentElement)
          .getPropertyValue('--font-keifont')
          .trim() || '"Hiragino Maru Gothic ProN", sans-serif';
      const bodyFont =
        '"Noto Sans JP", "Hiragino Kaku Gothic ProN", "Yu Gothic", sans-serif';
      const monoFont = 'ui-monospace, SFMono-Regular, Menlo, monospace';

      // 1. 背景＋ドット柄
      ctx.fillStyle = palette.bg;
      ctx.fillRect(0, 0, W, H);

      ctx.fillStyle = palette.dot;
      for (let y = 18; y < H; y += 26) {
        for (let x = 18; x < W; x += 26) {
          ctx.beginPath();
          ctx.arc(x, y, 2, 0, Math.PI * 2);
          ctx.fill();
        }
      }

      // 2. 背景に控えめな手描きステッカー装飾
      ctx.save();
      ctx.globalAlpha = themeId === 'navy' ? 0.16 : 0.22;
      if (boltImg) {
        ctx.save();
        ctx.translate(W - 105, 110);
        ctx.rotate(0.18);
        ctx.drawImage(boltImg, -95, -95, 190, 190);
        ctx.restore();
      }
      if (bearImg) {
        ctx.save();
        ctx.translate(92, H - 115);
        ctx.rotate(-0.14);
        ctx.drawImage(bearImg, -85, -85, 170, 170);
        ctx.restore();
      }
      ctx.restore();

      // 3. 外枠
      drawRoundedRect(ctx, 20, 20, W - 40, H - 40, 26);
      ctx.lineWidth = 5;
      ctx.strokeStyle = palette.frame;
      ctx.stroke();

      // 4. 上部タイトルバー
      if (stampImg) {
        ctx.drawImage(stampImg, 48, 42, 66, 66);
      }

      ctx.fillStyle = palette.titleColor;
      ctx.font = `400 44px ${headingFont}, ${bodyFont}`;
      ctx.textBaseline = 'middle';
      ctx.fillText(truncateCanvasText(ctx, cardHeadline, 820), 128, 76);

      // 右上タグピル
      const tagText = '#わたしの推しニコ3選';
      ctx.font = `700 20px ${bodyFont}`;
      const tagW = ctx.measureText(tagText).width + 34;
      drawRoundedRect(ctx, W - 48 - tagW, 52, tagW, 44, 22);
      ctx.fillStyle = palette.badgeBg;
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = palette.frame;
      ctx.stroke();
      ctx.fillStyle = palette.badgeText;
      ctx.textAlign = 'center';
      ctx.fillText(tagText, W - 48 - tagW / 2, 75);
      ctx.textAlign = 'left';

      // 区切り線
      ctx.fillStyle = palette.accentBar;
      drawRoundedRect(ctx, 48, 122, W - 96, 5, 3);
      ctx.fill();

      // 5. 選択した1〜3件の推しシーンカード
      const slots = selectedClips.slice(0, 3);
      const startY = 148;
      const cardH = 132;
      const gapY = 18;
      const cardX = 48;
      const cardW = W - 96;

      if (slots.length === 0) {
        drawRoundedRect(ctx, cardX, startY + 120, cardW, 140, 20);
        ctx.fillStyle = palette.cardBg;
        ctx.fill();
        ctx.fillStyle = palette.subTextColor;
        ctx.font = `700 28px ${bodyFont}`;
        ctx.textAlign = 'center';
        ctx.fillText('スタンプから1〜3シーンを選んでね！', W / 2, startY + 190);
        ctx.textAlign = 'left';
      } else {
        slots.forEach((clip, idx) => {
          const y = startY + idx * (cardH + gapY);

          // 影
          drawRoundedRect(ctx, cardX + 4, y + 5, cardW, cardH, 20);
          ctx.fillStyle = 'rgba(53, 44, 78, 0.16)';
          ctx.fill();

          // カード本体
          drawRoundedRect(ctx, cardX, y, cardW, cardH, 20);
          ctx.fillStyle = palette.cardBg;
          ctx.fill();
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = palette.cardBorder;
          ctx.stroke();

          // 左アクセントライン
          drawRoundedRect(ctx, cardX, y, 12, cardH, 6);
          ctx.fillStyle = idx === 0 ? '#FF7C60' : idx === 1 ? '#F2D47E' : '#1E6D85';
          ctx.fill();

          // 番号丸バッジ
          const cx = cardX + 54;
          const cy = y + cardH / 2;
          ctx.beginPath();
          ctx.arc(cx, cy, 26, 0, Math.PI * 2);
          ctx.fillStyle = idx === 0 ? '#FF7C60' : palette.badgeBg;
          ctx.fill();
          ctx.lineWidth = 2;
          ctx.strokeStyle = palette.frame;
          ctx.stroke();

          ctx.fillStyle = idx === 0 ? '#FFFFFF' : palette.badgeText;
          ctx.font = `800 24px ${monoFont}`;
          ctx.textAlign = 'center';
          ctx.fillText(`#${idx + 1}`, cx, cy + 1);
          ctx.textAlign = 'left';

          // 時刻ピル
          const timeX = cardX + 98;
          ctx.font = `800 22px ${monoFont}`;
          const timeW = Math.max(92, ctx.measureText(clip.time).width + 26);
          drawRoundedRect(ctx, timeX, y + 20, timeW, 34, 17);
          ctx.fillStyle = palette.badgeBg;
          ctx.fill();
          ctx.fillStyle = palette.badgeText;
          ctx.textAlign = 'center';
          ctx.fillText(clip.time, timeX + timeW / 2, y + 38);
          ctx.textAlign = 'left';

          // シーンタイトル
          const labelX = timeX + timeW + 16;
          const maxLabelW = cardX + cardW - labelX - 24;
          ctx.fillStyle = palette.textColor;
          ctx.font = `800 29px ${bodyFont}`;
          ctx.fillText(truncateCanvasText(ctx, clip.label, maxLabelW), labelX, y + 39);

          // 配信タイトル
          ctx.fillStyle = palette.subTextColor;
          ctx.font = `600 19px ${bodyFont}`;
          ctx.fillText(
            truncateCanvasText(ctx, `配信: ${clip.videoTitle}`, cardW - 122),
            timeX,
            y + 80
          );

          // ひとことメモ（任意）
          if (clip.memo?.trim()) {
            ctx.fillStyle = palette.accentBar;
            ctx.font = `700 18px ${bodyFont}`;
            ctx.fillText(
              truncateCanvasText(ctx, `💬 ${clip.memo.trim()}`, cardW - 122),
              timeX,
              y + 109
            );
          }
        });
      }

      // 6. フッター帯
      drawRoundedRect(ctx, 48, H - 78, W - 96, 44, 14);
      ctx.fillStyle = palette.footerBg;
      ctx.fill();

      ctx.fillStyle = palette.footerText;
      ctx.font = `700 20px ${bodyFont}`;
      ctx.fillText('⚡ ニコすこ！｜電撃ニコ 見どころアーカイブ解析所', 70, H - 55);

      ctx.font = `700 18px ${monoFont}`;
      ctx.textAlign = 'right';
      ctx.fillText('dengeki-analyze-bn51.vercel.app', W - 70, H - 55);
      ctx.textAlign = 'left';
    };

    void renderCard();
    return () => {
      cancelled = true;
    };
  }, [isOpen, selectedClips, cardHeadline, themeId]);

  if (!isOpen) return null;

  const toggleClip = (id: string) => {
    setSelectedIds((prev) => {
      if (prev.includes(id)) {
        return prev.filter((item) => item !== id);
      }
      if (prev.length >= 3) {
        return [...prev.slice(1), id];
      }
      return [...prev, id];
    });
  };

  const origin =
    typeof window !== 'undefined'
      ? window.location.origin
      : 'https://dengeki-analyze-bn51.vercel.app';
  const topClip = selectedClips[0];
  const shareUrl = topClip
    ? `${origin}/s/${encodeURIComponent(topClip.videoId)}${
        topClip.seconds > 0 ? `?t=${Math.floor(topClip.seconds)}` : ''
      }`
    : origin;

  const postText = [
    `${cardHeadline} ⚡`,
    ...selectedClips.map((c, idx) => `${idx + 1}. 【${c.time}】${c.label}`),
    '#電撃ニコ #ニコすこ #わたしの推しニコ3選',
  ].join('\n');

  const xIntentHref = `https://twitter.com/intent/tweet?text=${encodeURIComponent(
    postText
  )}&url=${encodeURIComponent(shareUrl)}`;

  const showNotice = (msg: string) => {
    setStatusNotice(msg);
    window.setTimeout(() => {
      setStatusNotice((prev) => (prev === msg ? '' : prev));
    }, 3500);
  };

  const getPngBlob = (): Promise<Blob | null> => {
    return new Promise((resolve) => {
      const canvas = canvasRef.current;
      if (!canvas) {
        resolve(null);
        return;
      }
      canvas.toBlob((blob) => resolve(blob), 'image/png');
    });
  };

  const handleDownloadPng = async () => {
    if (selectedClips.length === 0) return;
    setIsExporting(true);
    try {
      const blob = await getPngBlob();
      if (!blob) {
        showNotice('画像の生成に失敗しました');
        return;
      }
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'oshi-nico-3sen.png';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      showNotice('PNG画像を保存しました！XやLINEにそのまま添付して使えます');
    } finally {
      setIsExporting(false);
    }
  };

  const handleNativeImageShare = async () => {
    if (selectedClips.length === 0 || typeof navigator === 'undefined' || !navigator.share) {
      return;
    }
    setIsExporting(true);
    try {
      const blob = await getPngBlob();
      if (blob) {
        const file = new File([blob], 'oshi-nico-3sen.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: cardHeadline,
            text: `${postText}\n${shareUrl}`,
            files: [file],
          });
          return;
        }
      }
      await navigator.share({
        title: cardHeadline,
        text: postText,
        url: shareUrl,
      });
    } catch {
      // キャンセル時は何もしない
    } finally {
      setIsExporting(false);
    }
  };

  const handleCopyText = async () => {
    try {
      await navigator.clipboard.writeText(`${postText}\n${shareUrl}`);
      showNotice('紹介テキスト＋URLをコピーしました！');
    } catch {
      showNotice('コピーに失敗しました');
    }
  };

  const canUseNativeShare =
    typeof navigator !== 'undefined' && typeof navigator.share === 'function';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-nico-navy/60 backdrop-blur-[2px] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="oshi-card-modal-title"
    >
      <div
        ref={modalRef}
        tabIndex={-1}
        onClick={(e) => e.stopPropagation()}
        className="w-full max-w-3xl max-h-[90dvh] overflow-y-auto rounded-2xl bg-nico-base border border-nico-navy/20 shadow-2xl p-4 sm:p-6 space-y-4 text-nico-navy focus:outline-none animate-fadeIn"
      >
        <div className="flex items-center justify-between gap-2 border-b border-nico-navy/15 pb-3">
          <div className="min-w-0">
            <h2
              id="oshi-card-modal-title"
              className="font-heading font-normal text-base sm:text-lg text-nico-navy flex items-center gap-1.5"
            >
              <span className="nico-emoji" aria-hidden="true">✨</span>
              <span>#わたしの推しニコ3選 カードメーカー</span>
            </h2>
            <p className="text-[11px] text-nico-navy/65 mt-0.5">
              スタンプから1〜3シーンを選ぶだけで、手描きフレームつきのシェア画像を自動生成します
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="閉じる"
            className="text-xs font-bold px-2.5 py-1.5 rounded-lg border border-nico-navy/15 text-nico-navy hover:bg-nico-main/70 cursor-pointer shrink-0"
          >
            ✕ 閉じる
          </button>
        </div>

        {/* リアルタイムプレビュー（Canvas） */}
        <div className="rounded-xl overflow-hidden border border-nico-navy/20 bg-nico-main/40 shadow-xs">
          <canvas
            ref={canvasRef}
            width={1200}
            height={675}
            className="w-full h-auto block aspect-video"
          />
        </div>

        {/* カスタマイズ設定 */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <div className="space-y-1">
            <label
              htmlFor="oshi-card-author"
              className="block font-bold text-nico-navy"
            >
              お名前（任意・空欄なら「わたしの推しニコ3選！」）
            </label>
            <input
              id="oshi-card-author"
              name="oshiCardAuthor"
              type="text"
              maxLength={20}
              value={authorName}
              onChange={(e) => setAuthorName(e.target.value)}
              placeholder="例：エレメイト太郎"
              className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-3 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-nico-sub"
            />
          </div>

          <div className="space-y-1">
            <span className="block font-bold text-nico-navy">カード配色</span>
            <div className="flex items-center gap-1.5">
              {(Object.values(CARD_THEMES) as ThemePalette[]).map((t) => (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => setThemeId(t.id)}
                  className={`flex-1 py-1.5 px-2 rounded-lg text-[11px] font-extrabold cursor-pointer border transition-all ${
                    themeId === t.id
                      ? 'nico-btn-sub bg-nico-sub text-nico-navy border-nico-navy/25'
                      : 'bg-nico-main/55 hover:bg-nico-main text-nico-navy/80 border-nico-navy/15'
                  }`}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* シーン選択（最大3つ） */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <span className="font-bold text-nico-navy">
              載せるシーンを選ぶ（{selectedClips.length} / 3 件選択中）
            </span>
            <span className="text-[11px] text-nico-navy/60">
              ※4つ目を押すと一番古い選択と入れ替わります
            </span>
          </div>
          <div className="max-h-40 overflow-y-auto border border-nico-navy/15 rounded-xl divide-y divide-nico-navy/10 bg-nico-base">
            {bookmarks.map((bm) => {
              const rankIdx = selectedIds.indexOf(bm.id);
              const isSelected = rankIdx >= 0;
              return (
                <button
                  key={bm.id}
                  type="button"
                  onClick={() => toggleClip(bm.id)}
                  className={`w-full text-left px-3 py-2 flex items-center gap-2.5 text-xs cursor-pointer transition-colors ${
                    isSelected
                      ? 'bg-nico-sub/35 font-extrabold text-nico-navy'
                      : 'hover:bg-nico-main/40 text-nico-navy/85'
                  }`}
                >
                  <span
                    className={`w-6 h-6 rounded-full font-mono text-[11px] font-extrabold flex items-center justify-center shrink-0 ${
                      isSelected
                        ? 'bg-nico-sub text-nico-navy border border-nico-navy/25'
                        : 'bg-nico-main text-nico-navy/50 border border-nico-navy/15'
                    }`}
                  >
                    {isSelected ? `#${rankIdx + 1}` : '+'}
                  </span>
                  <span className="font-mono text-[11px] text-nico-teal shrink-0">
                    {bm.time}
                  </span>
                  <span className="truncate flex-1">{bm.label}</span>
                </button>
              );
            })}
          </div>
        </div>

        {statusNotice && (
          <div className="text-xs font-bold text-nico-teal bg-nico-teal/10 border border-nico-teal/30 rounded-lg px-3 py-2">
            {statusNotice}
          </div>
        )}

        {/* ワンタップ保存＆シェアボタン群 */}
        <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-nico-navy/10">
          <button
            type="button"
            disabled={selectedClips.length === 0}
            onClick={handleCopyText}
            className="nico-btn-soft bg-nico-main/70 hover:bg-nico-main text-nico-navy border border-nico-navy/15 font-bold text-xs px-3.5 py-2 rounded-xl cursor-pointer disabled:opacity-40"
          >
            📋 テキストをコピー
          </button>

          <a
            href={xIntentHref}
            target="_blank"
            rel="noopener noreferrer"
            className={`nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy border border-nico-navy/20 font-extrabold text-xs px-3.5 py-2 rounded-xl inline-flex items-center gap-1.5 ${
              selectedClips.length === 0 ? 'pointer-events-none opacity-40' : ''
            }`}
          >
            <span>𝕏 Xでポスト</span>
          </a>

          {canUseNativeShare && (
            <button
              type="button"
              disabled={selectedClips.length === 0 || isExporting}
              onClick={handleNativeImageShare}
              className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy border border-nico-navy/20 font-extrabold text-xs px-3.5 py-2 rounded-xl cursor-pointer disabled:opacity-40"
            >
              📤 画像ごとシェア
            </button>
          )}

          <button
            type="button"
            disabled={selectedClips.length === 0 || isExporting}
            onClick={handleDownloadPng}
            className="nico-btn-cta bg-nico-coral hover:bg-nico-coral/95 text-nico-navy font-extrabold text-xs sm:text-sm px-4 py-2 rounded-xl cursor-pointer disabled:opacity-40"
          >
            📥 画像を保存（PNG）
          </button>
        </div>
      </div>
    </div>
  );
}
