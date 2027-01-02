/**
 * 見どころピックアップ（「今日のいちニコ」・グラフ内の雷スタンプ）から
 * 除外する定型ラベル（開始・挨拶・終了・読み上げ・汎用プレースホルダー等）の判定。
 */
export const EXCLUDED_HIGHLIGHT_PATTERNS: RegExp[] = [
  // 開始・待機・オープニング系
  /ゲーム開始/,
  /配信開始/,
  /枠開始/,
  /本編開始/,
  /^開始$/,
  /^(?:配信|枠|本編|ゲーム)?スタート[!！〜~ー]*$/,
  /^op$/i,
  /^オープニング(?:[\s・]|$)/,
  /待機(?:枠|所|中)?/,
  /^(?:開幕|はじまり|始まり)(?:[\s]|$)/,
  // 挨拶・定型コール系（カタカナ・ひらがな両対応）
  /おは[ニコにこ]/,
  /こん[ニコにこ]/,
  /いらっしゃい/,
  /おつ[ニコにこ]/,
  /^(?:ご)?(?:挨拶|あいさつ)$/,
  /(?:最初|はじめ|終わり|おわり|締め|しめ)の(?:ご)?(?:挨拶|あいさつ)/,
  /^(?:ただいま|おかえり|おかえりなさい)$/,
  /^(?:お疲れ|おつかれ)(?:様|さま|さまでした|さまです)?[!！〜~ー]*$/,
  // 終了・エンディング・枠移動系
  /配信終了/,
  /枠終了/,
  /本編終了/,
  /枠移動/,
  /オフラインになる/,
  /(?:^|[\s【（(])終了(?:$|[\s】）)])/,
  /^(?:閉幕|おわり|終わり)(?:[\s]|$)/,
  /^ed$/i,
  /^(?:配信|枠)?エンディング(?:[\s・]|$)/,
  /^おやすみ[!！〜~ー]*$/,
  /^(?:バイバイ|ばいばい)[!！〜~ー]*$/,
  /^またね[!！〜~ー]*$/,
  // 定型進行・汎用プレースホルダー系
  /スパチャ読み/,
  /スーパーチャット読み/,
  /メンバー(?:シップ)?読み/,
  /^[（(【\[]?見どころ[）)】\]]?$/,
];

export function isExcludedHighlightLabel(label: string): boolean {
  const normalized = label.normalize('NFKC').trim();
  if (!normalized) return true;
  return EXCLUDED_HIGHLIGHT_PATTERNS.some((pattern) => pattern.test(normalized));
}

/**
 * 人気TOP10（タイムスタンプ部門）から除外する歌・歌唱系タイムスタンプの判定。
 */
const SINGING_LABEL_PATTERNS: RegExp[] = [
  /\d+\s*曲目/,
  /曲目/,
  /[♪🎵🎶🎤]/,
  /歌枠/,
  /カラオケ/,
  /アカペラ/,
  /熱唱/,
  /合唱/,
  /歌唱/,
  /弾き語り/,
  /鼻歌/,
  /ハモり?/,
  /アンコール/,
  /メドレー/,
  /歌ってみ/,
  /の歌(?:$|[\s』」】）)!！?？])/,
  /歌(?:う|い|っ(?:て|た)|え)/,
  /サビ/,
  /ラップ/,
];

const SINGING_STREAM_TITLE_PATTERN = /(?:歌枠|カラオケ|歌ってみた)/;

export function isSingingHighlightLabel(
  label: string,
  videoTitle?: string
): boolean {
  const normalized = label.normalize('NFKC').trim();
  if (!normalized) return false;
  if (SINGING_LABEL_PATTERNS.some((pattern) => pattern.test(normalized))) {
    return true;
  }
  // 歌枠配信内の「曲名 / アーティスト名」形式や『曲名』表記も歌系として除外
  if (videoTitle && SINGING_STREAM_TITLE_PATTERN.test(videoTitle)) {
    if (/\s[/／]\s/.test(normalized) || /^『.+』/.test(normalized)) {
      return true;
    }
  }
  return false;
}
