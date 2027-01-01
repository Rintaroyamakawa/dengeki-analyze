import { loadSfxVolume, normalizeSfxVolume } from '@/lib/settings';

type SfxKey = 'step' | 'success' | 'reset' | 'thanks';

const SFX_URLS: Record<SfxKey, string> = {
  step: '/sfx/easter-step.wav',
  success: '/sfx/easter-success.wav',
  reset: '/sfx/easter-reset.mp3',
  thanks: '/sfx/easter-thanks.wav',
};

// 全体的に耳に優しい控えめな基準音量（ユーザー設定 0〜100% を掛け算）
const BASE_GAINS: Record<SfxKey, number> = {
  step: 0.24,
  success: 0.32,
  reset: 0.28,
  thanks: 0.45,
};

let audioCtx: AudioContext | null = null;
const rawArrayCache: Partial<Record<SfxKey, ArrayBuffer>> = {};
const rawFetchPromises: Partial<Record<SfxKey, Promise<ArrayBuffer | null>>> = {};
const decodedBuffers: Partial<Record<SfxKey, AudioBuffer>> = {};
const decodePromises: Partial<Record<SfxKey, Promise<AudioBuffer | null>>> = {};

let activeSource: AudioBufferSourceNode | null = null;
let activeGain: GainNode | null = null;
let playRequestSeq = 0;
let audioWarmedUp = false;
let globalWarmupBound = false;

function resolveVolumeScale(volumeOverridePercent?: number): number {
  const pct =
    volumeOverridePercent !== undefined
      ? normalizeSfxVolume(volumeOverridePercent)
      : loadSfxVolume();
  return pct / 100;
}

function warmUpAudioHardware(ctx: AudioContext): void {
  if (audioWarmedUp) return;
  audioWarmedUp = true;
  try {
    // 1サンプルの無音を流してオーディオ出力パイプラインを事前に起床させ、初回発音ラグをゼロにする
    const silentBuffer = ctx.createBuffer(1, 1, ctx.sampleRate || 44100);
    const silentSource = ctx.createBufferSource();
    silentSource.buffer = silentBuffer;
    silentSource.connect(ctx.destination);
    silentSource.start(0);
  } catch {
    // ignore
  }
}

function getAudioContext(): AudioContext | null {
  if (typeof window === 'undefined') return null;
  if (!audioCtx) {
    const Ctor =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext?: typeof AudioContext })
        .webkitAudioContext;
    if (!Ctor) return null;
    audioCtx = new Ctor();
  }
  if (audioCtx.state === 'suspended') {
    void audioCtx.resume().then(() => {
      if (audioCtx) warmUpAudioHardware(audioCtx);
    }).catch(() => {});
  } else {
    warmUpAudioHardware(audioCtx);
  }
  return audioCtx;
}

/**
 * AudioContext を作らずにネットワーク取得だけ先に済ませる（ホバー時プリフェッチ用）
 */
function fetchRawAudio(key: SfxKey): Promise<ArrayBuffer | null> {
  if (rawArrayCache[key]) return Promise.resolve(rawArrayCache[key]!);
  if (!rawFetchPromises[key]) {
    rawFetchPromises[key] = fetch(SFX_URLS[key])
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => {
        if (arr) {
          rawArrayCache[key] = arr;
        } else {
          // 非200応答時はキャッシュを残さず次回クリックで再試行できるようにする
          delete rawFetchPromises[key];
        }
        return arr;
      })
      .catch(() => {
        delete rawFetchPromises[key];
        return null;
      });
  }
  return rawFetchPromises[key]!;
}

/**
 * Web Audio API の AudioBuffer（PCM）へ事前デコードして 0ms 遅延再生できるようにする
 */
async function loadDecodedBuffer(
  ctx: AudioContext,
  key: SfxKey
): Promise<AudioBuffer | null> {
  if (decodedBuffers[key]) return decodedBuffers[key]!;
  if (!decodePromises[key]) {
    decodePromises[key] = fetchRawAudio(key)
      .then((arr) => (arr ? ctx.decodeAudioData(arr.slice(0)) : null))
      .then((decoded) => {
        if (decoded) {
          decodedBuffers[key] = decoded;
        } else {
          delete decodePromises[key];
        }
        return decoded;
      })
      .catch(() => {
        delete decodePromises[key];
        return null;
      });
  }
  return decodePromises[key]!;
}

/**
 * ロゴにカーソルを乗せたタイミングで音源ファイルだけ事前取得しておく（初回クリック遅延防止）
 */
export function prefetchEasterStepRaw(): void {
  if (typeof window === 'undefined') return;
  void fetchRawAudio('step');
}

/**
 * ユーザー操作（pointerdown / keydown）をきっかけに AudioContext を即解錠し、
 * 全音源の PCM デコードとハードウェア起床を事前に完了させて1回目クリックの遅延を0msにする
 */
export function warmUpEasterSfxOnGesture(): void {
  if (typeof window === 'undefined') return;
  const ctx = getAudioContext();
  if (!ctx) return;
  void loadDecodedBuffer(ctx, 'step');
  void loadDecodedBuffer(ctx, 'success');
  void loadDecodedBuffer(ctx, 'thanks');
}

/**
 * ページ表示後のアイドル時にステップ音源を事前取得し、
 * 画面上の最初のタップ・クリック・キー操作で AudioContext 解錠＆PCMデコードを終わらせる
 */
export function initEasterSfxWarmup(): () => void {
  if (typeof window === 'undefined') return () => {};

  const idleTimer = window.setTimeout(() => {
    void fetchRawAudio('step');
  }, 800);

  if (globalWarmupBound) {
    return () => window.clearTimeout(idleTimer);
  }
  globalWarmupBound = true;

  const onFirstGesture = () => {
    warmUpEasterSfxOnGesture();
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
  };

  window.addEventListener('pointerdown', onFirstGesture, {
    capture: true,
    passive: true,
  });
  window.addEventListener('keydown', onFirstGesture, {
    capture: true,
    passive: true,
  });

  return () => {
    window.clearTimeout(idleTimer);
    window.removeEventListener('pointerdown', onFirstGesture, true);
    window.removeEventListener('keydown', onFirstGesture, true);
    globalWarmupBound = false;
  };
}

/**
 * 全4種の効果音・ボイスを Web Audio PCM バッファへ事前デコードする（クリック1回目で裏実行）
 */
export function preloadAllEasterSfx(): void {
  const ctx = getAudioContext();
  if (!ctx) return;
  void loadDecodedBuffer(ctx, 'step');
  void loadDecodedBuffer(ctx, 'success');
  void loadDecodedBuffer(ctx, 'reset');
  void loadDecodedBuffer(ctx, 'thanks');
}

/**
 * 再生中の効果音（シンセ／成功音／ブザー）を即座にカットする
 */
export function stopEasterStepNote(): void {
  const prevSource = activeSource;
  const prevGain = activeGain;
  activeSource = null;
  activeGain = null;

  if (prevSource) {
    try {
      prevSource.onended = null;
      prevSource.stop();
      prevSource.disconnect();
    } catch {
      // already stopped
    }
  }
  if (prevGain) {
    try {
      prevGain.disconnect();
    } catch {
      // ignore
    }
  }
}

function playBufferInstant(
  key: SfxKey,
  playbackRate: number,
  volumeOverridePercent?: number
): void {
  const scale = resolveVolumeScale(volumeOverridePercent);
  if (scale <= 0) {
    playRequestSeq += 1;
    stopEasterStepNote();
    return;
  }

  const ctx = getAudioContext();
  if (!ctx) return;

  const seq = ++playRequestSeq;
  stopEasterStepNote();

  const startWithBuffer = (buffer: AudioBuffer) => {
    if (seq !== playRequestSeq) return;
    stopEasterStepNote();

    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      source.playbackRate.value = playbackRate;
      gain.gain.value = Math.min(1, BASE_GAINS[key] * scale);

      source.connect(gain);
      gain.connect(ctx.destination);
      source.onended = () => {
        if (activeSource === source) {
          activeSource = null;
          activeGain = null;
        }
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };

      activeSource = source;
      activeGain = gain;
      source.start(0);
    } catch {
      // ignore playback errors
    }
  };

  const cached = decodedBuffers[key];
  if (cached) {
    startWithBuffer(cached);
  } else {
    void loadDecodedBuffer(ctx, key).then((decoded) => {
      if (decoded) startWithBuffer(decoded);
    });
  }
}

/**
 * stepIndex (0始まり) に応じて半音ずつピッチを上げて単音再生する。
 * 例: 0 = 原音, 1 = +1半音, 12 = +1オクターブ, 24 = +2オクターブ
 */
export function playEasterStepNote(
  stepIndex: number,
  volumeOverridePercent?: number
): void {
  playBufferInstant(
    'step',
    Math.pow(2, Math.max(0, stepIndex) / 12),
    volumeOverridePercent
  );
}

export function playEasterSuccessSfx(volumeOverridePercent?: number): void {
  playBufferInstant('success', 1, volumeOverridePercent);
}

export function playEasterResetSfx(volumeOverridePercent?: number): void {
  playBufferInstant('reset', 1, volumeOverridePercent);
}

/**
 * 25回目から0.5秒後、感謝イラスト出現の瞬間にファンファーレの余韻を切らずに重ねて再生する
 */
export function playEasterThanksVoice(volumeOverridePercent?: number): void {
  const scale = resolveVolumeScale(volumeOverridePercent);
  if (scale <= 0) return;

  const ctx = getAudioContext();
  if (!ctx) return;

  const startVoice = (buffer: AudioBuffer) => {
    try {
      const source = ctx.createBufferSource();
      const gain = ctx.createGain();
      source.buffer = buffer;
      gain.gain.value = Math.min(1, BASE_GAINS.thanks * scale);
      source.connect(gain);
      gain.connect(ctx.destination);
      source.onended = () => {
        try {
          source.disconnect();
          gain.disconnect();
        } catch {
          // ignore
        }
      };
      source.start(0);
    } catch {
      // ignore playback errors
    }
  };

  const cached = decodedBuffers.thanks;
  if (cached) {
    startVoice(cached);
  } else {
    void loadDecodedBuffer(ctx, 'thanks').then((decoded) => {
      if (decoded) startVoice(decoded);
    });
  }
}
