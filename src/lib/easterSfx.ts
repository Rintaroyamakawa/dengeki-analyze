let audioCtx: AudioContext | null = null;
let stepBuffer: AudioBuffer | null = null;
let stepBufferPromise: Promise<AudioBuffer | null> | null = null;
let activeSource: AudioBufferSourceNode | null = null;
let activeGain: GainNode | null = null;
let resetAudio: HTMLAudioElement | null = null;
let playRequestSeq = 0;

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
    void audioCtx.resume().catch(() => {});
  }
  return audioCtx;
}

async function loadStepBuffer(ctx: AudioContext): Promise<AudioBuffer | null> {
  if (stepBuffer) return stepBuffer;
  if (!stepBufferPromise) {
    stepBufferPromise = fetch('/sfx/easter-step.wav')
      .then((res) => (res.ok ? res.arrayBuffer() : null))
      .then((arr) => (arr ? ctx.decodeAudioData(arr) : null))
      .then((decoded) => {
        if (decoded) stepBuffer = decoded;
        return decoded;
      })
      .catch(() => {
        stepBufferPromise = null;
        return null;
      });
  }
  return stepBufferPromise;
}

/**
 * 再生中のシンセ音を即座にカットする（連打時の重複・濁り防止）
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

/**
 * stepIndex (0始まり) に応じて半音ずつピッチを上げて単音再生する。
 * 例: 0 = 原音, 1 = +1半音, 12 = +1オクターブ, 24 = +2オクターブ
 */
export function playEasterStepNote(stepIndex: number): void {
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
      source.playbackRate.value = Math.pow(2, Math.max(0, stepIndex) / 12);
      gain.gain.value = 0.5;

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
      // ignore audio playback errors
    }
  };

  if (stepBuffer) {
    startWithBuffer(stepBuffer);
  } else {
    void loadStepBuffer(ctx).then((decoded) => {
      if (decoded) startWithBuffer(decoded);
    });
  }
}

export function preloadEasterResetSfx(): void {
  if (typeof window === 'undefined' || resetAudio) return;
  try {
    const audio = new Audio('/sfx/easter-reset.mp3');
    audio.preload = 'auto';
    audio.volume = 0.65;
    resetAudio = audio;
  } catch {
    // ignore
  }
}

export function playEasterResetSfx(): void {
  playRequestSeq += 1;
  stopEasterStepNote();
  if (typeof window === 'undefined') return;
  try {
    if (!resetAudio) {
      const audio = new Audio('/sfx/easter-reset.mp3');
      audio.volume = 0.65;
      resetAudio = audio;
    }
    resetAudio.currentTime = 0;
    void resetAudio.play().catch(() => {});
  } catch {
    // ignore
  }
}
