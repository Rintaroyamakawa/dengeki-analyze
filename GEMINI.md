# ニコすこ！ 引き継ぎドキュメント（Antigravity用）

## 1. サイト概要・技術スタック
- **サービス名**: ニコすこ！｜電撃ニコ 見どころアーカイブ解析所
- **技術構成**: Next.js (App Router / TypeScript / Turbopack), Firebase (Auth / Firestore), GitHub Actions, Vercel
- **Vercelプロジェクト**: `dengeki-analyze` / `dengeki-analyze-8pv5` / `dengeki-analyze-bn51`（すべて同一リポジトリを参照）
- **主な機能**:
  - YouTube配信アーカイブのコメント・ライブチャットからタイムスタンプ／盛り上がりグラフ（赤棒・青線）を自動集計
  - 動画モーダル再生（`-5秒` / `+5秒` / `初めへ` / `BookmarkButton`）
  - クロス検索（ひらがな・カタカナ・漢字ゆれ対応）
  - マイ切り抜きポイント（ブックマーク・フォルダ分類・メモ・Firebaseクラウド同期）
  - 今日のいちニコ（`IchinikoCard`）
  - VAPID / Web Push 通知（Service Worker: `sw.js`）
  - `/admin`（ローカル専用データ収集・カテゴリ/キーワード管理ダッシュボード）
  - `/settings`（サイト設定ページ）

## 2. これまでの修正・実装履歴
1. **Web Push通知の持続時間改善**
   - 通知がすぐ消える問題を、`sw.js` に `requireInteraction: true` を追加して解消済み。
2. **`BookmarkButton` 移動に伴うビルドエラー（`TS2304`）の原因特定と修正案作成**
   - `src/components/ArchiveExplorer.tsx` の動画モーダル下部操作バー（`+5秒 ⏩` 横）に `<BookmarkButton />` を移動した際、`isBookmarked` と `item` をそのまま貼ってしまい、スコープ外エラー（`TS2304`）で Vercel の3プロジェクトすべてが `Error` になっていた。
   - **修正内容**: モーダル下部でも上部と同じ `isCurrentModalBookmarked` / `currentModalVideoId` / `currentModalVideoTitle` / `toggleBookmarkForTarget(...)` を使う形に修正（`key` も `bottom_${currentModalVideoId}_${activeItem.seconds}` に分離）。
3. **カテゴリ自動判定が公開版で反映されない問題の特定**
   - `/admin` で新ジャンル（`⬛⬜ポケモンBW2`, `⛑️スーパーマリオ オデッセイ`）とキーワードを追加し、公開版に項目自体は出たが自動判定が走らない状態だった。
   - **原因**: `src/app/api/category-config/route.ts` の型（`CategoryConfigData`）・`DEFAULT_CONFIG`・`GET`・`POST` が `categoryKeywords` を扱っておらず、`src/config/category-config.json` にキーワードが保存・返却されていなかった。
   - **修正方針**: 初期の仕組み（`src/config/category-config.json` ＋ `/api/category-config`）を唯一の正解（Single Source of Truth）に統一し、今後コード修正なしで `/admin` からキーワード追加→JSON更新→GitHubプッシュだけで公開版に反映される構成にする。

## 3. 関連ファイルの現状と役割
- `src/components/ArchiveExplorer.tsx`: メインUI。動画モーダル・グラフ・検索・ブックマーク・カテゴリ絞り込みを担当。`getCategory` 内で `manualAssignments` → `MANUAL_CATEGORY` → `categoryKeywords` → `matchCategoryFromText` の順で判定している。
- `src/config/category-config.json`: カテゴリ・シリーズ・手動割り当て・キーワードの一元管理先。`⬛⬜ポケモンBW2` と `⛑️スーパーマリオ オデッセイ` および `categoryKeywords` を統合した版を用意済み。
- `src/app/api/category-config/route.ts`: 上記JSONを読み書きするAPI。`categoryKeywords` 対応版を用意済み。
- `src/lib/categoryClassifier.server.ts`: サーバー側で `category-config.json` を読むヘルパー（`categoryKeywords` 対応済み）。
- `src/lib/categoryClassifier.ts`: デフォルトカテゴリ・キーワードのフォールバック定義（新項目は未反映のまま残っている可能性あり）。

## 4. 気をつけたいハマりどころ・次に確認／対応すること
### ハマりどころ
- モーダル等UI移動時の変数スコープ切れ（`TS2304`）
- ローカル設定とリモート／Vercelデプロイのコミット乖離

### 現在の作業メモ（次に確認／対応すること）
1. **ファイル反映＆デプロイ確認**
   - 修正済みの `src/components/ArchiveExplorer.tsx`、`src/config/category-config.json`、`src/app/api/category-config/route.ts` がローカルに保存され、GitHubへプッシュ→Vercel 3プロジェクトが `Ready`（緑）になることを確認する。
2. **公開版のAPIと自動判定の確認**
   - 公開URLの `/api/category-config` を開き、`categoryKeywords` に `⬛⬜ポケモンBW2` と `⛑️スーパーマリオ オデッセイ` が返ってくるか確認する。
3. **`/admin` 側の送信内容チェック（必要なら）**
   - `/admin` の保存処理（`POST /api/category-config`）で `categoryKeywords` が正しく送信されているか確認する。
4. **不要なハードコードの整理（任意）**
   - 安定稼働を確認したら、`ArchiveExplorer.tsx` 内の `matchCategoryFromText` や `src/lib/categoryClassifier.ts` との二重管理を整理し、設定JSONだけで回る状態にする。

## 5. Antigravity への指示メモ
- このドキュメントとワークスペース内の実ファイル（特に `src/config/category-config.json`, `src/app/api/category-config/route.ts`, `src/components/ArchiveExplorer.tsx`）を前提に作業すること。
- 修正時は結論と該当コードを先に提示し、分からない点は推測で断定せず明示すること。

## 6. デザインシステム・ガイドライン（カラー・フォント・シェイプ）
今後 UI の作成・修正・CSS/Tailwind の調整を行う際は、以下のカラーパレット・配色比率・フォント・シェイプルールに従うこと。

### 基本方針
- **背景は白（ライトモード：`#FFFFFF`）**をベースにする。
- 情報密度の高いアーカイブ解析所として、**70 : 25 : 5（〜70 : 15 : 15）**の比率を目安に構成する。
- 真っ黒（`#000000`）は使わず、本文や枠線には**紺色（`#352C4E`）**を使用して全体の統一感を出す。
- **「ポップな見出し・配色」×「シャープで読みやすい解析データ」**のバランスを意識する。
- **コーラル（`#FF7C60`）は「1画面1箇所」の最重要CTAボタンのみ**（例：トップ画面の `▶ 再生する`、設定ページの `完了してトップへ戻る`、モーダルの `送信する`/`ログイン`/`作成する`）。その他の操作ボタン・選択状態・強調ピルには**濃い黄色（`#F2D47E` / `nico-sub`）**を使用する（グラフの赤棒データ表示は除く）。

### カラーパレットと CSS 変数
```css
:root {
  --bg-base: #FFFFFF;      /* ベース：白（R255 G255 B255） */
  --color-main: #F8F2E4;   /* メイン：彩度を抑えた淡いクリーム（R248 G242 B228） */
  --color-sub: #F2D47E;    /* サブ：ややオレンジ寄りの落ち着いた黄色（R242 G212 B126） */
  --accent-navy: #352C4E;  /* アクセント（引き締め）：深い紺色（R53 G44 B78） */
  --accent-coral: #FF7C60; /* アクセント（操作・誘導）：コーラル（R255 G124 B96） */
  --accent-teal: #1E6D85;  /* アクセント（強調・解析）：深緑/ティール（R30 G109 B133） */
}
```

### フォントルール
- **見出し（ポップ）**：`けいふぉんと`（`src/app/fonts/keifont.woff2` / `font-heading` クラス、Apache License 2.0）。元が太めの書体のため `font-weight: 400` で使用し疑似ボールドを避ける。
- **本文・動画タイトル・説明文（シャープ・高可読性）**：`Geist` + `Noto Sans JP`（`font-sans`）。
- **解析データ・タイムスタンプ・時刻・数値**：`Geist Mono`（`font-mono`）＋ `tabular-nums`（数字幅揃え）。

### シェイプ（角丸・枠線）ルール
- **カード・解析パネル**：引き締まった `rounded-xl`（12px）＋ 細枠 `border-nico-navy/15`。
- **操作ボタン・入力欄・内側コンテナ**：シャープな `rounded-lg`（8px）。
- **モーダル**：`rounded-2xl`（16px）＋ 紺系オーバーレイ `bg-nico-navy/55〜65`（`bg-black` 不使用）。
- **タグ・バッジ・カテゴリピル・ヘッダーボタン**：ポップな `rounded-full`。

## 7. プロダクト方針（ターゲット別の2本柱）
今後の機能設計・UI改善は以下の2つの軸を両立させること（ライト層向け画面は任天堂のように引き算して明快に保ち、切り抜き支援系の専門機能は押した先やスタンプ画面・設定ON時など邪魔にならない位置へ収める）。
- **ライト層向け**：「毎日ちょっと見に来たくなるサイト」（今日のいちニコ＋プッシュ通知、3分ダイジェスト、気分6タグ、人気TOP10 など1タップで楽しい体験）
- **切り抜き制作者向け**：「切り抜き支援ツールとして手放せないサイト」（盛り上がりグラフ、プレイヤー内ミニ波形、ニコすこ！スタンプのフォルダ分類＆メモ、見どころ発掘など。※YouTube規約・公式ガイドラインを遵守し、動画DLや声の無断AI学習などグレー領域には踏み込まない）
