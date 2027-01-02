'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import dynamic from 'next/dynamic';
import type { User } from 'firebase/auth';
import type { IchinikoPlayPayload, MyBookmark } from '@/types/archive';

const OshiThreeCardModal = dynamic(
  () => import('@/features/bookmarks/OshiThreeCardModal'),
  { ssr: false }
);

type BookmarkSectionProps = {
  isAuthReady: boolean;
  currentUser: User | null;
  myBookmarks: MyBookmark[];
  visibleBookmarks: MyBookmark[];
  bookmarkFolders: string[];
  selectedBookmarkFolder: string;
  folderDescriptions: Record<string, string>;
  selectedBookmarkIds: string[];
  dismissingBookmarkIds: string[];
  onOpenAuthModal: () => void;
  onSelectFolder: (folder: string) => void;
  onAddFolder: (name: string, description: string) => void;
  onDeleteFolder: (name: string) => void;
  onToggleSelectBookmark: (id: string) => void;
  onToggleSelectAll: () => void;
  onBulkRemove: () => void;
  onRemoveBookmark: (id: string, e: React.MouseEvent) => void;
  onUpdateBookmarkMeta: (
    id: string,
    patch: Partial<Pick<MyBookmark, 'folder' | 'memo'>>
  ) => void;
  onSelectArchive: (videoId: string, title?: string) => void;
  onPlayClip: (payload: IchinikoPlayPayload) => void;
  onGoToArchives?: () => void;
};

export default function BookmarkSection({
  isAuthReady,
  currentUser,
  myBookmarks,
  visibleBookmarks,
  bookmarkFolders,
  selectedBookmarkFolder,
  folderDescriptions,
  selectedBookmarkIds,
  dismissingBookmarkIds,
  onOpenAuthModal,
  onSelectFolder,
  onAddFolder,
  onDeleteFolder,
  onToggleSelectBookmark,
  onToggleSelectAll,
  onBulkRemove,
  onRemoveBookmark,
  onUpdateBookmarkMeta,
  onSelectArchive,
  onPlayClip,
  onGoToArchives,
}: BookmarkSectionProps) {
  const [isCreatingFolder, setIsCreatingFolder] = useState(false);
  const [isClosingFolder, setIsClosingFolder] = useState(false);
  const [isOshiCardOpen, setIsOshiCardOpen] = useState(false);
  const [newFolderName, setNewFolderName] = useState('');
  const [newFolderDesc, setNewFolderDesc] = useState('');
  const [openMemoId, setOpenMemoId] = useState<string | null>(null);
  const [memoDraft, setMemoDraft] = useState('');

  const allFolderNames = useMemo(() => {
    return Array.from(
      new Set([
        ...bookmarkFolders,
        ...myBookmarks.map((b) => (b.folder || '').trim()).filter(Boolean),
      ])
    );
  }, [bookmarkFolders, myBookmarks]);

  const folderCountMap = useMemo(() => {
    const map = new Map<string, number>();
    for (const b of myBookmarks) {
      const f = (b.folder || '').trim();
      if (f) {
        map.set(f, (map.get(f) ?? 0) + 1);
      }
    }
    return map;
  }, [myBookmarks]);

  const unfiledCount = useMemo(
    () => myBookmarks.filter((b) => !(b.folder || '').trim()).length,
    [myBookmarks]
  );

  const finishCloseFolderModal = useCallback(() => {
    setIsCreatingFolder(false);
    setIsClosingFolder(false);
    setNewFolderName('');
    setNewFolderDesc('');
  }, []);

  const triggerCloseFolderModal = useCallback(() => {
    if (isClosingFolder) return;
    setIsClosingFolder(true);
    window.setTimeout(() => {
      finishCloseFolderModal();
    }, 280);
  }, [finishCloseFolderModal, isClosingFolder]);

  useEffect(() => {
    if (!isCreatingFolder) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        triggerCloseFolderModal();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isCreatingFolder, triggerCloseFolderModal]);

  const handleSubmitNewFolder = () => {
    if (isClosingFolder || !newFolderName.trim()) return;
    onAddFolder(newFolderName, newFolderDesc);
    setIsClosingFolder(true);
    window.setTimeout(() => {
      finishCloseFolderModal();
    }, 280);
  };

  return (
    <>
      {isAuthReady && !currentUser && (
        <div className="bg-nico-teal/10 border border-nico-teal/30 rounded-xl p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
          <p className="text-nico-navy">
            <span className="nico-emoji mr-1" aria-hidden="true">💡</span>そのまま<strong>このブラウザ内に保存</strong>されています。PCとスマホでニコすこ！スタンプを揃えたい場合のみ、ニックネームまたはGoogleで連携できます。
          </p>
          <button
            type="button"
            onClick={onOpenAuthModal}
            className="nico-btn-soft bg-nico-sub hover:bg-nico-sub/85 text-nico-navy ring-1 ring-nico-navy/15 font-extrabold px-3.5 py-1.5 rounded-lg cursor-pointer shrink-0 inline-flex items-center gap-1"
          >
            <span className="nico-emoji" aria-hidden="true">☁️</span>
            <span>マルチ端末連携（任意）</span>
          </button>
        </div>
      )}

      {myBookmarks.length > 0 && (
        <>
          <div className="bg-nico-main/55 border border-nico-sub rounded-xl p-3 shadow-xs space-y-2.5 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-bold text-nico-navy inline-flex items-center gap-1">
                <span className="nico-emoji" aria-hidden="true">📁</span>
                <span>ファイル一覧（自分で作成・整理）</span>
              </span>
              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => setIsOshiCardOpen(true)}
                  className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy ring-1 ring-nico-navy/15 font-extrabold px-3 py-1 rounded-lg transition-colors cursor-pointer inline-flex items-center gap-1"
                  title="スタンプから1〜3つ選んでシェア用画像カードを作成"
                >
                  <span className="nico-emoji" aria-hidden="true">✨</span>
                  <span>推しニコ3選カードを作る</span>
                </button>
                {!isCreatingFolder && (
                  <button
                    type="button"
                    onClick={() => setIsCreatingFolder(true)}
                    className="nico-btn-soft bg-nico-base hover:bg-nico-main/70 text-nico-navy border border-nico-navy/20 font-bold px-3 py-1 rounded-lg transition-colors cursor-pointer"
                  >
                    ＋ ファイルを新規作成
                  </button>
                )}
              </div>
            </div>

            {isCreatingFolder && (
              <div
                className={
                  isClosingFolder
                    ? 'fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-300 ease-in bg-nico-navy/0 opacity-0 pointer-events-none'
                    : 'fixed inset-0 z-50 flex items-center justify-center p-4 transition-opacity duration-200 ease-out bg-nico-navy/50 backdrop-blur-[1px] opacity-100'
                }
                onClick={triggerCloseFolderModal}
                role="dialog"
                aria-modal="true"
                aria-labelledby="new-folder-modal-title"
              >
                <div
                  className={
                    isClosingFolder
                      ? 'bg-nico-base border border-nico-sub rounded-2xl shadow-xl w-full max-w-md p-4 space-y-3 text-xs transition-all duration-300 ease-in opacity-0 translate-y-8'
                      : 'bg-nico-base border border-nico-sub rounded-2xl shadow-xl w-full max-w-md p-4 space-y-3 text-xs transition-all duration-200 ease-out opacity-100 translate-y-0'
                  }
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="flex items-center justify-between border-b border-nico-navy/10 pb-2">
                    <span
                      id="new-folder-modal-title"
                      className="font-heading font-normal text-sm text-nico-navy inline-flex items-center gap-1"
                    >
                      <span className="nico-emoji" aria-hidden="true">📁</span>
                      <span>新しいファイルを作成</span>
                    </span>
                    <button
                      type="button"
                      onClick={triggerCloseFolderModal}
                      aria-label="閉じる"
                      className="text-nico-navy/60 hover:text-nico-navy font-bold px-1.5 py-0.5 rounded cursor-pointer"
                    >
                      ✕
                    </button>
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="new-folder-title-input" className="block font-bold text-nico-navy">
                      ファイルタイトル
                    </label>
                    <input
                      id="new-folder-title-input"
                      name="newFolderName"
                      type="text"
                      value={newFolderName}
                      onChange={(e) => setNewFolderName(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) {
                          e.preventDefault();
                          handleSubmitNewFolder();
                        }
                      }}
                      placeholder="例：神リアクション集、お気に入り名場面"
                      className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-nico-sub"
                      autoFocus
                    />
                  </div>

                  <div className="space-y-1">
                    <label htmlFor="new-folder-desc-input" className="block font-bold text-nico-navy">
                      説明文（任意）
                    </label>
                    <textarea
                      id="new-folder-desc-input"
                      name="newFolderDesc"
                      rows={2}
                      value={newFolderDesc}
                      onChange={(e) => setNewFolderDesc(e.target.value)}
                      placeholder="このファイルの用途やメモを書いてね"
                      className="w-full border border-nico-navy/25 bg-nico-base text-nico-navy rounded-lg px-2.5 py-1.5 text-xs focus:outline-none focus:ring-2 focus:ring-nico-sub"
                    />
                  </div>

                  <div className="flex items-center justify-end gap-1.5 pt-1">
                    <button
                      type="button"
                      onClick={triggerCloseFolderModal}
                      className="bg-nico-main/60 hover:bg-nico-main text-nico-navy font-bold px-3 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      キャンセル
                    </button>
                    <button
                      type="button"
                      onClick={handleSubmitNewFolder}
                      disabled={!newFolderName.trim() || isClosingFolder}
                      className="bg-nico-coral hover:bg-nico-coral/90 disabled:opacity-40 text-nico-navy font-extrabold px-3.5 py-1.5 rounded-lg transition-colors cursor-pointer"
                    >
                      作成する
                    </button>
                  </div>
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => onSelectFolder('all')}
                className={
                  selectedBookmarkFolder === 'all'
                    ? 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-nico-sub text-nico-navy ring-1 ring-nico-navy/20'
                    : 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-nico-base hover:bg-nico-sub/40 text-nico-navy border border-nico-navy/15'
                }
              >
                すべて ({myBookmarks.length})
              </button>
              {allFolderNames.length > 0 && (
                <button
                  type="button"
                  onClick={() => onSelectFolder('unfiled')}
                  className={
                    selectedBookmarkFolder === 'unfiled'
                      ? 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-nico-sub text-nico-navy ring-1 ring-nico-navy/20'
                      : 'px-2.5 py-1 rounded-full font-bold transition-colors cursor-pointer bg-nico-base hover:bg-nico-sub/40 text-nico-navy border border-nico-navy/15'
                  }
                >
                  未分類 ({unfiledCount})
                </button>
              )}
              {allFolderNames.map((folderName) => (
                <span
                  key={folderName}
                  className={
                    selectedBookmarkFolder === folderName
                      ? 'inline-flex items-center gap-1 rounded-full font-bold transition-colors bg-nico-sub text-nico-navy ring-1 ring-nico-navy/20'
                      : 'inline-flex items-center gap-1 rounded-full font-bold transition-colors bg-nico-base hover:bg-nico-sub/40 text-nico-navy border border-nico-navy/15'
                  }
                >
                  <button
                    type="button"
                    onClick={() => onSelectFolder(folderName)}
                    className="pl-2.5 pr-1 py-1 cursor-pointer inline-flex items-center gap-1"
                  >
                    <span className="nico-emoji" aria-hidden="true">📁</span>
                    <span>{folderName} ({folderCountMap.get(folderName) ?? 0})</span>
                  </button>
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onDeleteFolder(folderName);
                    }}
                    title={`${folderName} を削除`}
                    aria-label={`${folderName} を削除`}
                    className="pr-2 py-1 text-[10px] opacity-70 hover:opacity-100 cursor-pointer"
                  >
                    ✕
                  </button>
                </span>
              ))}
            </div>

            {selectedBookmarkFolder !== 'all' &&
              selectedBookmarkFolder !== 'unfiled' &&
              folderDescriptions[selectedBookmarkFolder] && (
                <p className="text-[11px] text-nico-navy bg-nico-base/90 border border-nico-navy/15 rounded-lg px-2.5 py-1.5">
                  {folderDescriptions[selectedBookmarkFolder]}
                </p>
              )}
          </div>

          <div className="bg-nico-base border border-nico-navy/15 rounded-xl p-3 shadow-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <label className="flex items-center gap-2 cursor-pointer font-bold text-nico-navy select-none">
              <input
                id="bookmark-select-all"
                name="bookmarkSelectAll"
                type="checkbox"
                checked={
                  visibleBookmarks.length > 0 &&
                  selectedBookmarkIds.length === visibleBookmarks.length
                }
                disabled={visibleBookmarks.length === 0}
                onChange={onToggleSelectAll}
                className="w-4 h-4 accent-nico-navy rounded border-nico-navy/30 cursor-pointer disabled:opacity-40"
              />
              すべて選択 ({selectedBookmarkIds.length} / {visibleBookmarks.length}件 選択中)
            </label>

            <button
              type="button"
              disabled={selectedBookmarkIds.length === 0}
              onClick={onBulkRemove}
              className="bg-nico-teal/12 hover:bg-nico-teal/20 text-nico-teal border border-nico-teal/35 font-bold px-3 py-1.5 rounded-lg transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer flex items-center justify-center gap-1"
            >
              <span className="nico-emoji" aria-hidden="true">🗑️</span>
              <span>選択した項目を一括削除 ({selectedBookmarkIds.length}件)</span>
            </button>
          </div>
        </>
      )}

      {myBookmarks.length === 0 ? (
        <div className="bg-nico-base border border-nico-navy/15 rounded-xl p-8 sm:p-10 text-center text-nico-navy/70 text-sm space-y-3">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/question-mascot.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-20 h-20 sm:w-24 sm:h-24 mx-auto object-contain select-none pointer-events-none"
          />
          <p className="font-heading font-normal text-base text-nico-navy inline-flex items-center justify-center gap-1.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/lottie/nicosuko_bookmark_on_picture.png"
              alt=""
              aria-hidden="true"
              className="nico-emoji w-5 h-5 object-contain shrink-0 select-none pointer-events-none"
            />
            <span>ニコすこ！スタンプはまだありません</span>
          </p>
          <p className="text-xs text-nico-navy/60">
            配信の見どころ横にあるスタンプボタンを押すとここに保存されます！
          </p>
          {onGoToArchives && (
            <button
              type="button"
              onClick={onGoToArchives}
              className="nico-btn-sub bg-nico-sub hover:bg-nico-sub/90 text-nico-navy font-extrabold text-xs sm:text-sm px-5 py-2 rounded-xl border border-nico-navy/15 cursor-pointer inline-flex items-center gap-1.5 mt-1"
            >
              <span>アーカイブから見どころを探す →</span>
            </button>
          )}
        </div>
      ) : visibleBookmarks.length === 0 ? (
        <div className="bg-nico-base border border-nico-navy/15 rounded-xl p-8 text-center text-nico-navy/70 text-xs space-y-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src="/logo/question-mascot.png"
            alt=""
            aria-hidden="true"
            className="nico-emoji w-16 h-16 sm:w-20 sm:h-20 mx-auto object-contain select-none pointer-events-none"
          />
          <p className="font-bold text-sm text-nico-navy">
            {selectedBookmarkFolder === 'unfiled'
              ? '未分類のニコすこ！スタンプはありません'
              : `ファイル「${selectedBookmarkFolder}」にはまだニコすこ！スタンプがありません`}
          </p>
          <p className="text-nico-navy/60">
            「すべて」から各カードのプルダウンでファイルに振り分けられます。
          </p>
          <button
            type="button"
            onClick={() => onSelectFolder('all')}
            className="nico-btn-soft bg-nico-sub hover:bg-nico-sub/85 text-nico-navy font-bold px-3 py-1.5 rounded-lg cursor-pointer mt-1"
          >
            すべて表示へ戻る
          </button>
        </div>
      ) : (
        <div className="space-y-3">
          {visibleBookmarks.map((clip) => {
            const isChecked = selectedBookmarkIds.includes(clip.id);
            const isDismissing = dismissingBookmarkIds.includes(clip.id);
            return (
              <div
                key={clip.id}
                className={`nico-panel bg-nico-base border border-nico-navy/15 rounded-xl shadow-xs p-3.5 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 sm:gap-4 transition-all duration-300 ease-out ${
                  isDismissing
                    ? 'opacity-0 -translate-y-4 pointer-events-none'
                    : isChecked
                    ? 'opacity-100 translate-y-0 bg-nico-sub/25 border-nico-sub'
                    : 'opacity-100 translate-y-0 hover:bg-nico-main/35'
                }`}
              >
                <div className="flex items-start sm:items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                  <input
                    type="checkbox"
                    name={`bookmark_select_${clip.id}`}
                    aria-label={`${clip.label} を選択`}
                    checked={isChecked}
                    onChange={() => onToggleSelectBookmark(clip.id)}
                    className="w-4 h-4 accent-nico-navy rounded border-nico-navy/30 cursor-pointer mt-1 sm:mt-0 shrink-0"
                  />

                  <img
                    src={`https://i.ytimg.com/vi/${clip.videoId}/mqdefault.jpg`}
                    alt={clip.videoTitle}
                    width={320}
                    height={180}
                    loading="lazy"
                    className="w-24 sm:w-28 aspect-video object-cover rounded shrink-0 bg-nico-navy cursor-pointer"
                    onClick={() => onSelectArchive(clip.videoId, clip.videoTitle)}
                  />
                  <div className="space-y-1 min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-1.5 sm:gap-2">
                      <span
                        onClick={() =>
                          onPlayClip({
                            videoId: clip.videoId,
                            videoTitle: clip.videoTitle,
                            time: clip.time,
                            seconds: clip.seconds,
                            label: clip.label,
                          })
                        }
                        className="font-mono font-bold text-nico-navy bg-nico-sub/65 border border-nico-sub px-2 py-0.5 rounded cursor-pointer hover:bg-nico-sub text-xs transition-colors"
                      >
                        ▶ {clip.time} から再生
                      </span>
                      <span className="text-[10px] text-nico-navy/55">{clip.createdAt}</span>
                    </div>
                    <h4 className="text-xs font-extrabold text-nico-navy line-clamp-1">
                      {clip.label}
                    </h4>
                    <p className="text-[11px] text-nico-navy/65 line-clamp-1">
                      動画: {clip.videoTitle}
                    </p>
                    <div className="pt-1 flex flex-wrap items-center gap-2">
                      <select
                        name={`bookmark_folder_${clip.id}`}
                        value={clip.folder || ''}
                        onChange={(e) =>
                          onUpdateBookmarkMeta(clip.id, { folder: e.target.value })
                        }
                        className="border border-nico-navy/20 bg-nico-main/35 rounded-md px-2 py-0.5 text-[11px] font-bold text-nico-navy cursor-pointer focus:outline-none focus:ring-2 focus:ring-nico-sub"
                        aria-label="所属ファイル"
                      >
                        <option value="">未分類</option>
                        {allFolderNames.map((fName) => (
                          <option key={fName} value={fName}>
                            {fName}
                          </option>
                        ))}
                      </select>
                      {openMemoId !== clip.id && (
                        <button
                          type="button"
                          onClick={() => {
                            setOpenMemoId(clip.id);
                            setMemoDraft(clip.memo || '');
                          }}
                          className="text-[11px] text-nico-navy bg-nico-main/60 hover:bg-nico-main border border-nico-sub rounded px-2 py-0.5 truncate max-w-full cursor-pointer transition-colors inline-flex items-center gap-1"
                        >
                          <span className="nico-emoji" aria-hidden="true">📝</span>
                          <span className="truncate">{clip.memo ? clip.memo : 'メモを追加'}</span>
                        </button>
                      )}
                    </div>
                    {openMemoId === clip.id && (
                      <div className="pt-1.5 flex flex-col sm:flex-row items-stretch sm:items-center gap-1.5">
                        <input
                          id={`bookmark-memo-${clip.id}`}
                          name={`bookmark_memo_${clip.id}`}
                          type="text"
                          value={memoDraft}
                          onChange={(e) => setMemoDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') {
                              onUpdateBookmarkMeta(clip.id, { memo: memoDraft.trim() });
                              setOpenMemoId(null);
                            }
                          }}
                          placeholder="説明メモを入力（例：神リアクション、あとで見返す）"
                          className="flex-1 border border-nico-navy/25 rounded-lg px-2.5 py-1 text-xs text-nico-navy focus:outline-none focus:ring-2 focus:ring-nico-sub"
                          autoFocus
                        />
                        <div className="flex items-center gap-1 justify-end">
                          <button
                            type="button"
                            onClick={() => {
                              onUpdateBookmarkMeta(clip.id, { memo: memoDraft.trim() });
                              setOpenMemoId(null);
                            }}
                            className="bg-nico-sub hover:bg-nico-sub/85 text-nico-navy ring-1 ring-nico-navy/15 font-extrabold text-xs px-2.5 py-1 rounded-lg transition-colors cursor-pointer"
                          >
                            保存
                          </button>
                          <button
                            type="button"
                            onClick={() => setOpenMemoId(null)}
                            className="bg-nico-main/60 hover:bg-nico-main text-nico-navy font-bold text-xs px-2 py-1 rounded-lg transition-colors cursor-pointer"
                          >
                            キャンセル
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0 self-end sm:self-center">
                  <button
                    type="button"
                    onClick={(e) => onRemoveBookmark(clip.id, e)}
                    title="ニコすこ！スタンプを解除"
                    aria-label="ニコすこ！スタンプを解除"
                    className="p-1.5 rounded-lg hover:bg-nico-main/60 transition-transform active:scale-90 cursor-pointer"
                  >
                    <img
                      src="/lottie/nicosuko_bookmark_on_picture.png"
                      alt=""
                      aria-hidden="true"
                      className="w-6 h-6 object-contain select-none"
                    />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
      {isOshiCardOpen && (
        <OshiThreeCardModal
          isOpen={isOshiCardOpen}
          bookmarks={myBookmarks}
          initialSelectedIds={selectedBookmarkIds}
          onClose={() => setIsOshiCardOpen(false)}
        />
      )}
    </>
  );
}
