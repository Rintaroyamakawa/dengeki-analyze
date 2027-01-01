'use client';

import { useEffect, useRef, useState } from 'react';
import { useModalA11y } from '@/lib/useModalA11y';

type ThanksEasterEggModalProps = {
  isOpen: boolean;
  onClose: () => void;
};

type ConfettiShape = 'rect' | 'streamer' | 'circle' | 'star';

type ConfettiParticle = {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  aspect: number;
  color: string;
  shape: ConfettiShape;
  rotation: number;
  vr: number;
  tilt: number;
  vtilt: number;
  wobble: number;
  vwobble: number;
  life: number;
  maxLife: number;
};

type BurstFlash = {
  x: number;
  y: number;
  life: number;
  maxLife: number;
};

const CONFETTI_COLORS = [
  '#FFD43B',
  '#F2D47E',
  '#FF7C60',
  '#FF5C8D',
  '#33D1C6',
  '#FF9F43',
  '#7CE868',
  '#6CC7DF',
  '#FFFFFF',
];

function drawStar(
  ctx: CanvasRenderingContext2D,
  radius: number,
  points: number
) {
  ctx.beginPath();
  for (let i = 0; i < points * 2; i += 1) {
    const r = i % 2 === 0 ? radius : radius * 0.44;
    const angle = (i * Math.PI) / points - Math.PI / 2;
    const px = Math.cos(angle) * r;
    const py = Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
  ctx.fill();
}

export default function ThanksEasterEggModal({
  isOpen,
  onClose,
}: ThanksEasterEggModalProps) {
  const modalRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const [canClose, setCanClose] = useState(false);

  // 「閉じる」ボタン以外（背景クリック・Escapeキー）では閉じられないように制御
  useModalA11y(isOpen, modalRef, onClose, { handleEscape: false });

  // イラスト出現から5秒後に「閉じる」ボタンをゆっくりフェードイン表示
  useEffect(() => {
    if (!isOpen) return;
    const unlockTimer = window.setTimeout(() => {
      setCanClose(true);
    }, 5000);
    return () => {
      window.clearTimeout(unlockTimer);
      setCanClose(false);
    };
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen || typeof window === 'undefined') return;
    if (
      window.matchMedia &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches
    ) {
      return;
    }

    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    let width = window.innerWidth;
    let height = window.innerHeight;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      width = window.innerWidth;
      height = window.innerHeight;
      canvas.width = Math.floor(width * dpr);
      canvas.height = Math.floor(height * dpr);
      canvas.style.width = `${width}px`;
      canvas.style.height = `${height}px`;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    };
    resize();
    window.addEventListener('resize', resize);

    const particles: ConfettiParticle[] = [];
    const flashes: BurstFlash[] = [];

    const spawnBurst = (
      side: 'left' | 'right',
      count: number,
      powerScale = 1,
      withFlash = false
    ) => {
      const rect = modalRef.current?.getBoundingClientRect();
      // モーダル左右のクラッカー付近から画面全体へ斜め上内側へパンッと派手に発射
      const originX = rect
        ? side === 'left'
          ? Math.max(12, rect.left + 10)
          : Math.min(width - 12, rect.right - 10)
        : side === 'left'
        ? width * 0.08
        : width * 0.92;
      const originY = rect
        ? rect.top + rect.height * 0.56
        : height * 0.56;

      if (withFlash) {
        flashes.push({ x: originX, y: originY, life: 0, maxLife: 18 });
      }

      const baseAngle = side === 'left' ? -Math.PI * 0.28 : -Math.PI * 0.72;
      const spread = 0.92;
      const speedBase = Math.min(24, Math.max(13, width * 0.018)) * powerScale;
      const shapes: ConfettiShape[] = [
        'rect',
        'rect',
        'streamer',
        'streamer',
        'circle',
        'star',
        'star',
      ];

      for (let i = 0; i < count; i += 1) {
        const angle = baseAngle + (Math.random() - 0.5) * spread;
        const speed = speedBase * (0.42 + Math.random() * 0.9);
        const shape = shapes[Math.floor(Math.random() * shapes.length)];
        particles.push({
          x: originX + (Math.random() - 0.5) * 18,
          y: originY + (Math.random() - 0.5) * 26,
          vx: Math.cos(angle) * speed,
          vy: Math.sin(angle) * speed - (3 + Math.random() * 4.5),
          size:
            shape === 'star'
              ? 7.5 + Math.random() * 7
              : shape === 'circle'
              ? 3.8 + Math.random() * 4
              : 7.5 + Math.random() * 7.5,
          aspect:
            shape === 'streamer'
              ? 2.8 + Math.random() * 1.8
              : 0.5 + Math.random() * 0.38,
          color: CONFETTI_COLORS[Math.floor(Math.random() * CONFETTI_COLORS.length)],
          shape,
          rotation: Math.random() * Math.PI * 2,
          vr: (Math.random() - 0.5) * 0.22,
          tilt: Math.random() * Math.PI * 2,
          vtilt: 0.09 + Math.random() * 0.14,
          wobble: Math.random() * Math.PI * 2,
          vwobble: 0.055 + Math.random() * 0.075,
          life: 0,
          maxLife: 210 + Math.floor(Math.random() * 100),
        });
      }
    };

    let rafId: number | null = null;
    let lastTime = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(2, (now - lastTime) / 16.667);
      lastTime = now;

      ctx.clearRect(0, 0, width, height);

      // 発射瞬間のキラッと光るリング閃光
      for (let i = flashes.length - 1; i >= 0; i -= 1) {
        const f = flashes[i];
        f.life += dt;
        if (f.life >= f.maxLife) {
          flashes.splice(i, 1);
          continue;
        }
        const t = f.life / f.maxLife;
        const radius = 14 + t * 92;
        ctx.save();
        ctx.globalAlpha = (1 - t) * 0.65;
        ctx.strokeStyle = '#FFF5C0';
        ctx.lineWidth = Math.max(1, (1 - t) * 6);
        ctx.beginPath();
        ctx.arc(f.x, f.y, radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      for (let i = particles.length - 1; i >= 0; i -= 1) {
        const p = particles[i];
        p.life += dt;
        if (p.life >= p.maxLife || p.y > height + 50) {
          particles.splice(i, 1);
          continue;
        }

        const drag = Math.pow(0.966, dt);
        p.vx *= drag;
        p.vy = p.vy * drag + 0.145 * dt;
        p.wobble += p.vwobble * dt;
        p.x += (p.vx + Math.sin(p.wobble) * 0.95) * dt;
        p.y += p.vy * dt;
        p.rotation += p.vr * dt;
        p.tilt += p.vtilt * dt;

        const fadeStart = p.maxLife * 0.74;
        const alpha =
          p.life > fadeStart
            ? Math.max(0, 1 - (p.life - fadeStart) / (p.maxLife - fadeStart))
            : 1;

        ctx.save();
        ctx.globalAlpha = alpha;
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rotation);
        ctx.fillStyle = p.color;

        if (p.shape === 'circle') {
          ctx.beginPath();
          ctx.arc(0, 0, p.size, 0, Math.PI * 2);
          ctx.fill();
        } else if (p.shape === 'star') {
          ctx.scale(Math.cos(p.tilt) * 0.35 + 0.65, 1);
          drawStar(ctx, p.size, 4);
        } else {
          // ひらひら回転する紙吹雪・長めリボンテープ
          const flipY = Math.max(0.22, Math.abs(Math.cos(p.tilt)));
          const w = p.size * p.aspect;
          const h = p.size * flipY;
          ctx.fillRect(-w / 2, -h / 2, w, h);
        }
        ctx.restore();
      }

      if (particles.length > 0 || flashes.length > 0) {
        rafId = window.requestAnimationFrame(tick);
      } else {
        rafId = null;
        ctx.clearRect(0, 0, width, height);
      }
    };

    const startLoop = () => {
      if (rafId === null) {
        lastTime = performance.now();
        rafId = window.requestAnimationFrame(tick);
      }
    };

    // 第1波：着地ドンッ（56% ≒ 345ms）の瞬間に左右クラッカーからド派手に発射！
    const burst1 = window.setTimeout(() => {
      spawnBurst('left', 80, 1.3, true);
      spawnBurst('right', 80, 1.3, true);
      startLoop();
    }, 330);

    // 第2波：少し遅れて高めのアーチで華やかに追加発射
    const burst2 = window.setTimeout(() => {
      spawnBurst('left', 45, 1.05, false);
      spawnBurst('right', 45, 1.05, false);
      startLoop();
    }, 560);

    // 第3波：余韻を長く盛り上げるキラキラ追い打ち
    const burst3 = window.setTimeout(() => {
      spawnBurst('left', 36, 0.85, false);
      spawnBurst('right', 36, 0.85, false);
      startLoop();
    }, 980);

    return () => {
      window.clearTimeout(burst1);
      window.clearTimeout(burst2);
      window.clearTimeout(burst3);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
      window.removeEventListener('resize', resize);
      ctx.clearRect(0, 0, width, height);
    };
  }, [isOpen]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center bg-nico-navy/65 backdrop-blur-xs p-4 overflow-hidden animate-thanks-overlay"
      role="dialog"
      aria-modal="true"
      aria-label="Thanks for using!!"
    >
      <canvas
        ref={canvasRef}
        aria-hidden="true"
        className="fixed inset-0 z-20 pointer-events-none"
      />
      <div
        ref={modalRef}
        tabIndex={-1}
        className="relative z-10 w-full max-w-4xl rounded-2xl bg-nico-base border-2 border-nico-sub shadow-2xl overflow-hidden text-nico-navy focus:outline-none animate-thanks-drop"
      >
        <div className="bg-white">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/thanks-secret.jpg?v=2"
            alt="THANKS for using!!"
            width={1200}
            height={600}
            className="w-full max-h-[75vh] object-contain block mx-auto select-none"
          />
        </div>
        <div className="relative px-4 py-3.5 sm:px-24 sm:py-4 flex flex-col items-center justify-center gap-2.5 bg-nico-base border-t border-nico-navy/15 text-center">
          <div className="min-w-0">
            <p className="font-heading font-normal text-sm sm:text-base text-nico-navy flex items-center justify-center gap-1.5">
              <span className="nico-emoji" aria-hidden="true">⚡</span>
              <span>見つけてくれてありがとう！</span>
            </p>
            <p className="font-heading font-normal text-xs sm:text-[13px] text-nico-navy/70 mt-1">
              ニコすこ！をご利用いただきありがとうございます！
            </p>
          </div>
          <button
            type="button"
            disabled={!canClose}
            aria-hidden={!canClose}
            tabIndex={canClose ? 0 : -1}
            onClick={() => {
              if (canClose) onClose();
            }}
            className={`nico-btn-sub sm:absolute sm:right-5 sm:top-1/2 sm:-translate-y-1/2 bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-heading font-normal text-xs sm:text-sm px-4 py-1.5 rounded-lg shrink-0 transition-opacity duration-1000 ease-out ${
              canClose
                ? 'opacity-100 cursor-pointer pointer-events-auto'
                : 'opacity-0 pointer-events-none select-none'
            }`}
          >
            閉じる
          </button>
        </div>
      </div>
    </div>
  );
}
