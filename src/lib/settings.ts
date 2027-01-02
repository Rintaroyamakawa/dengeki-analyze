import type { ExplorerSiteSettings } from '@/types/archive';

export const SITE_SETTINGS_STORAGE_KEY = 'nicosuko_site_settings_v1';

export type UiStyle =
  | 'normal'
  | 'famicom'
  | 'hyperpop'
  | 'contemporary'
  | 'guidebook';

export const DEFAULT_UI_STYLE: UiStyle = 'normal';

export const UI_STYLE_OPTIONS: Array<{
  id: UiStyle;
  icon: string;
  label: string;
  badge: string;
  desc: string;
}> = [
  {
    id: 'normal',
    icon: '🎮',
    label: 'ノーマルゲーム風',
    badge: '少し8bit',
    desc: 'ぷっくり立体ボタンとさりげないドット感・ゲームカーソルを組み合わせた標準スタイル',
  },
  {
    id: 'famicom',
    icon: '👾',
    label: 'ファミコン風',
    badge: '8bitレトロ',
    desc: '角丸なしのドット枠・RPG風二重ウィンドウ・ドット文字と点滅カーソルで懐かしく表示',
  },
  {
    id: 'hyperpop',
    icon: '⚡',
    label: 'ハイパーポップ風',
    badge: '弾むポップ',
    desc: '斜めストライプや虹色ライン・弾むバウンス演出で元気いっぱいに盛り上げるスタイル',
  },
  {
    id: 'contemporary',
    icon: '◻️',
    label: 'コンテンポラリ風',
    badge: '白黒×黄',
    desc: 'グラフ以外を白・黒・黄色だけで研ぎ澄ませた、シンプルで洗練されたミニマルスタイル',
  },
  {
    id: 'guidebook',
    icon: '📖',
    label: '攻略本風',
    badge: '方眼＆太枠',
    desc: '方眼ノート紙面・くっきり太枠＆ベタ影・蛍光マーカー見出しのゲーム攻略本スタイル',
  },
];

export function normalizeUiStyle(value: unknown): UiStyle {
  if (
    value === 'normal' ||
    value === 'famicom' ||
    value === 'hyperpop' ||
    value === 'contemporary' ||
    value === 'guidebook'
  ) {
    return value;
  }
  return DEFAULT_UI_STYLE;
}

export const DEFAULT_EXPLORER_SITE_SETTINGS: ExplorerSiteSettings = {
  defaultSortOrder: 'newest',
  defaultShowTsLine: true,
  defaultShowChatLine: true,
  showIchinikoCard: true,
  autoStopAtSceneEnd: true,
};

export const DEFAULT_SFX_VOLUME = 50;

export function normalizeSfxVolume(value: unknown): number {
  const num = Number(value);
  if (!Number.isFinite(num)) return DEFAULT_SFX_VOLUME;
  return Math.max(0, Math.min(100, Math.round(num)));
}

export function loadSfxVolume(): number {
  if (typeof window === 'undefined') return DEFAULT_SFX_VOLUME;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_SFX_VOLUME;
    const parsed = JSON.parse(raw) as { sfxVolume?: unknown };
    if (parsed.sfxVolume === undefined) return DEFAULT_SFX_VOLUME;
    return normalizeSfxVolume(parsed.sfxVolume);
  } catch {
    return DEFAULT_SFX_VOLUME;
  }
}

export function loadExplorerSiteSettings(): ExplorerSiteSettings {
  if (typeof window === 'undefined') return DEFAULT_EXPLORER_SITE_SETTINGS;
  try {
    const raw = window.localStorage.getItem(SITE_SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_EXPLORER_SITE_SETTINGS;
    const parsed = JSON.parse(raw) as Partial<ExplorerSiteSettings>;
    return {
      ...DEFAULT_EXPLORER_SITE_SETTINGS,
      ...parsed,
    };
  } catch {
    return DEFAULT_EXPLORER_SITE_SETTINGS;
  }
}
