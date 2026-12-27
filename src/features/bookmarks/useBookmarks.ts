'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
  serverTimestamp,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { MyBookmark } from '@/types/archive';

const BOOKMARKS_KEY = 'my_clip_bookmarks';
const FOLDERS_KEY = 'nicosuko_bookmark_folders_v1';
const FOLDER_DESCS_KEY = 'nicosuko_bookmark_folder_descs_v1';

type FolderSettingsDoc = {
  bookmarkFolders?: unknown;
  folderDescriptions?: unknown;
};

function sanitizeFolderList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return Array.from(
    new Set(
      raw
        .filter((x): x is string => typeof x === 'string')
        .map((x) => x.trim())
        .filter(Boolean)
    )
  );
}

function sanitizeFolderDescriptions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object') return {};
  const result: Record<string, string> = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const cleanKey = k.trim();
    if (cleanKey && typeof v === 'string' && v.trim()) {
      result[cleanKey] = v.trim();
    }
  }
  return result;
}

export function useBookmarks() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(() => !auth || !db);
  const [syncingBookmarks, setSyncingBookmarks] = useState(false);

  const [myBookmarks, setMyBookmarks] = useState<MyBookmark[]>([]);
  const [bookmarkFolders, setBookmarkFolders] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(FOLDERS_KEY);
      return sanitizeFolderList(raw ? JSON.parse(raw) : []);
    } catch {
      return [];
    }
  });
  const [selectedBookmarkFolder, setSelectedBookmarkFolder] = useState<string>('all');
  const [folderDescriptions, setFolderDescriptions] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(FOLDER_DESCS_KEY);
      return sanitizeFolderDescriptions(raw ? JSON.parse(raw) : {});
    } catch {
      return {};
    }
  });
  const [selectedBookmarkIds, setSelectedBookmarkIds] = useState<string[]>([]);
  const [dismissingBookmarkIds, setDismissingBookmarkIds] = useState<string[]>([]);

  const foldersRef = useRef<string[]>(bookmarkFolders);
  const folderDescsRef = useRef<Record<string, string>>(folderDescriptions);
  const bookmarksRef = useRef<MyBookmark[]>(myBookmarks);

  useEffect(() => {
    foldersRef.current = bookmarkFolders;
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(bookmarkFolders));
    } catch {
      // ignore storage errors
    }
  }, [bookmarkFolders]);

  useEffect(() => {
    folderDescsRef.current = folderDescriptions;
    try {
      localStorage.setItem(FOLDER_DESCS_KEY, JSON.stringify(folderDescriptions));
    } catch {
      // ignore storage errors
    }
  }, [folderDescriptions]);

  useEffect(() => {
    bookmarksRef.current = myBookmarks;
  }, [myBookmarks]);

  const persistFoldersToCloud = useCallback(
    async (
      uid: string,
      nextFolders: string[],
      nextDescriptions: Record<string, string>
    ) => {
      if (!db) return;
      try {
        await setDoc(
          doc(db, 'users', uid, 'settings', 'ichiniko'),
          {
            bookmarkFolders: nextFolders,
            folderDescriptions: nextDescriptions,
            updatedAtMs: Date.now(),
            updatedAt: serverTimestamp(),
          },
          {
            mergeFields: [
              'bookmarkFolders',
              'folderDescriptions',
              'updatedAtMs',
              'updatedAt',
            ],
          }
        );
      } catch (err) {
        console.error('フォルダ設定のクラウド保存に失敗しました:', err);
      }
    },
    []
  );

  // 初回ローカル保存分の即時読込 & Firebase 認証状態監視・リアルタイム同期
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      try {
        const savedBookmarks = localStorage.getItem(BOOKMARKS_KEY);
        if (savedBookmarks) {
          const parsed = JSON.parse(savedBookmarks);
          if (Array.isArray(parsed)) {
            setMyBookmarks(parsed);
          }
        }
      } catch (e) {
        console.error('切り抜きポイントの読み込みに失敗しました:', e);
      }
    });

    if (!auth || !db) {
      return () => {
        cancelled = true;
      };
    }

    let unsubscribeBookmarks: (() => void) | null = null;
    let unsubscribeFolders: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setCurrentUser(user);
      setIsAuthReady(true);

      if (unsubscribeBookmarks) {
        unsubscribeBookmarks();
        unsubscribeBookmarks = null;
      }
      if (unsubscribeFolders) {
        unsubscribeFolders();
        unsubscribeFolders = null;
      }

      if (!user || !db) {
        const savedBookmarks = localStorage.getItem(BOOKMARKS_KEY);
        if (savedBookmarks) {
          try {
            setMyBookmarks(JSON.parse(savedBookmarks));
          } catch {
            setMyBookmarks([]);
          }
        } else {
          setMyBookmarks([]);
        }
        return;
      }

      setSyncingBookmarks(true);
      const userBookmarksCol = collection(db, 'users', user.uid, 'bookmarks');

      try {
        const rawLocal = localStorage.getItem(BOOKMARKS_KEY);
        if (rawLocal) {
          const localList: MyBookmark[] = JSON.parse(rawLocal);
          if (Array.isArray(localList) && localList.length > 0) {
            const existingSnap = await getDocs(userBookmarksCol);
            const existingIds = new Set(existingSnap.docs.map((d) => d.id));
            const batch = writeBatch(db);
            let hasNewToUpload = false;

            localList.forEach((item) => {
              if (item?.id && !existingIds.has(item.id)) {
                const ref = doc(db!, 'users', user.uid, 'bookmarks', item.id);
                batch.set(ref, {
                  ...item,
                  createdAtMs: item.createdAtMs ?? Date.now(),
                });
                hasNewToUpload = true;
              }
            });

            if (hasNewToUpload) {
              await batch.commit();
            }
          }
        }
      } catch (err) {
        console.error('ローカル切り抜きポイントの統合に失敗しました:', err);
      }

      unsubscribeBookmarks = onSnapshot(
        userBookmarksCol,
        (snapshot) => {
          const cloudList: MyBookmark[] = snapshot.docs.map((d) => {
            const val = d.data() as MyBookmark;
            return {
              ...val,
              id: d.id,
            };
          });
          cloudList.sort((a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0));
          setMyBookmarks(cloudList);
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(cloudList));
          setSyncingBookmarks(false);
        },
        (err) => {
          console.error('クラウド同期の監視に失敗しました:', err);
          setSyncingBookmarks(false);
        }
      );

      // フォルダ一覧・説明文のリアルタイム同期（初回のみローカル作成分を安全マージ）
      let handledInitialFolderSync = false;
      const settingsDocRef = doc(db, 'users', user.uid, 'settings', 'ichiniko');
      unsubscribeFolders = onSnapshot(
        settingsDocRef,
        (snap) => {
          if (snap.metadata.hasPendingWrites) return;
          const remote = (snap.exists() ? snap.data() : {}) as FolderSettingsDoc;
          const hasCloudFolders = Array.isArray(remote.bookmarkFolders);
          const cloudFolders = sanitizeFolderList(remote.bookmarkFolders);
          const cloudDescs = sanitizeFolderDescriptions(remote.folderDescriptions);

          if (!handledInitialFolderSync) {
            handledInitialFolderSync = true;
            if (!hasCloudFolders) {
              // クラウドにまだフォルダ配列がない場合、ローカル分を初回アップロード
              if (
                foldersRef.current.length > 0 ||
                Object.keys(folderDescsRef.current).length > 0
              ) {
                persistFoldersToCloud(
                  user.uid,
                  foldersRef.current,
                  folderDescsRef.current
                );
              }
              return;
            }
          }

          setBookmarkFolders(cloudFolders);
          setFolderDescriptions(cloudDescs);
        },
        (err) => {
          console.error('フォルダ設定のクラウド同期監視エラー:', err);
        }
      );
    });

    return () => {
      cancelled = true;
      unsubscribeAuth();
      if (unsubscribeBookmarks) unsubscribeBookmarks();
      if (unsubscribeFolders) unsubscribeFolders();
    };
  }, [persistFoldersToCloud]);

  const bookmarkedIdSet = useMemo(
    () => new Set(myBookmarks.map((b) => b.id)),
    [myBookmarks]
  );

  const bookmarkedClipIds = useMemo(
    () => myBookmarks.map((b) => b.id),
    [myBookmarks]
  );

  const toggleBookmarkForTarget = useCallback(
    async (
      targetVideoId: string,
      targetVideoTitle: string,
      item: { time: string; seconds: number; label: string }
    ) => {
      if (!targetVideoId) return;
      const clipId = `${targetVideoId}_${item.seconds}`;
      const exists = myBookmarks.some((b) => b.id === clipId);

      if (exists) {
        const updated = myBookmarks.filter((b) => b.id !== clipId);
        setMyBookmarks(updated);
        setSelectedBookmarkIds((prev) => prev.filter((id) => id !== clipId));
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));

        if (currentUser && db) {
          await deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', clipId)).catch(
            console.error
          );
        }
      } else {
        const nowMs = Date.now();
        const newBookmark: MyBookmark = {
          id: clipId,
          videoId: targetVideoId,
          videoTitle: targetVideoTitle || '無題の配信',
          time: item.time,
          seconds: item.seconds,
          label: item.label,
          createdAt: new Date(nowMs).toLocaleString('ja-JP'),
          createdAtMs: nowMs,
        };
        const updated = [newBookmark, ...myBookmarks];
        setMyBookmarks(updated);
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));

        if (currentUser && db) {
          await setDoc(
            doc(db, 'users', currentUser.uid, 'bookmarks', clipId),
            newBookmark
          ).catch(console.error);
        }
      }
    },
    [myBookmarks, currentUser]
  );

  const removeBookmark = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      if (dismissingBookmarkIds.includes(id)) return;

      setDismissingBookmarkIds((prev) => [...prev, id]);

      window.setTimeout(async () => {
        setMyBookmarks((prev) => {
          const updated = prev.filter((b) => b.id !== id);
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
          return updated;
        });
        setSelectedBookmarkIds((prev) => prev.filter((i) => i !== id));
        setDismissingBookmarkIds((prev) => prev.filter((i) => i !== id));

        if (currentUser && db) {
          await deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id)).catch(
            console.error
          );
        }
      }, 300);
    },
    [dismissingBookmarkIds, currentUser]
  );

  const toggleSelectBookmark = useCallback((id: string) => {
    setSelectedBookmarkIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  }, []);

  const toggleSelectAllBookmarks = useCallback(() => {
    setSelectedBookmarkIds((prev) =>
      prev.length === myBookmarks.length ? [] : myBookmarks.map((b) => b.id)
    );
  }, [myBookmarks]);

  const handleBulkRemoveBookmarks = useCallback(() => {
    if (selectedBookmarkIds.length === 0) return;
    if (!confirm(`選択した ${selectedBookmarkIds.length}件の切り抜きポイントを削除しますか？`)) {
      return;
    }

    const targetIds = [...selectedBookmarkIds];
    setDismissingBookmarkIds((prev) => Array.from(new Set([...prev, ...targetIds])));

    window.setTimeout(async () => {
      setMyBookmarks((prev) => {
        const updated = prev.filter((b) => !targetIds.includes(b.id));
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
        return updated;
      });
      setSelectedBookmarkIds([]);
      setDismissingBookmarkIds((prev) => prev.filter((i) => !targetIds.includes(i)));

      if (currentUser && db) {
        try {
          const batch = writeBatch(db);
          targetIds.forEach((id) => {
            batch.delete(doc(db!, 'users', currentUser.uid, 'bookmarks', id));
          });
          await batch.commit();
        } catch (err) {
          console.error('クラウド一括削除に失敗しました:', err);
        }
      }
    }, 300);
  }, [selectedBookmarkIds, currentUser]);

  const updateBookmarkMeta = useCallback(
    async (id: string, patch: Partial<Pick<MyBookmark, 'folder' | 'memo'>>) => {
      let nextItem: MyBookmark | undefined;
      const updated = myBookmarks.map((b) => {
        if (b.id !== id) return b;
        nextItem = { ...b, ...patch };
        return nextItem;
      });
      setMyBookmarks(updated);
      localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));

      if (currentUser && db && nextItem) {
        await setDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id), nextItem, {
          merge: true,
        }).catch(console.error);
      }
    },
    [myBookmarks, currentUser]
  );

  const addBookmarkFolder = useCallback(
    (name: string, description: string) => {
      const trimmed = name.trim();
      if (!trimmed) return;
      const descTrimmed = description.trim();

      const nextFolders = foldersRef.current.includes(trimmed)
        ? foldersRef.current
        : [...foldersRef.current, trimmed];
      const nextDescs = { ...folderDescsRef.current };
      if (descTrimmed) {
        nextDescs[trimmed] = descTrimmed;
      } else {
        delete nextDescs[trimmed];
      }

      setBookmarkFolders(nextFolders);
      setFolderDescriptions(nextDescs);
      setSelectedBookmarkFolder(trimmed);

      if (currentUser) {
        persistFoldersToCloud(currentUser.uid, nextFolders, nextDescs);
      }
    },
    [currentUser, persistFoldersToCloud]
  );

  const deleteBookmarkFolder = useCallback(
    (targetName: string) => {
      const nextFolders = foldersRef.current.filter((f) => f !== targetName);
      const nextDescs = { ...folderDescsRef.current };
      delete nextDescs[targetName];

      setBookmarkFolders(nextFolders);
      setFolderDescriptions(nextDescs);

      const affectedIds: string[] = [];
      const updatedBookmarks = bookmarksRef.current.map((b) => {
        if ((b.folder || '').trim() === targetName) {
          affectedIds.push(b.id);
          return { ...b, folder: '' };
        }
        return b;
      });

      setMyBookmarks(updatedBookmarks);
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updatedBookmarks));
      } catch {
        // ignore
      }

      if (selectedBookmarkFolder === targetName) {
        setSelectedBookmarkFolder('all');
      }

      if (currentUser && db) {
        persistFoldersToCloud(currentUser.uid, nextFolders, nextDescs);
        if (affectedIds.length > 0) {
          const batch = writeBatch(db);
          for (const clipId of affectedIds) {
            batch.set(
              doc(db, 'users', currentUser.uid, 'bookmarks', clipId),
              { folder: '' },
              { merge: true }
            );
          }
          batch.commit().catch((err) => {
            console.error('フォルダ削除に伴うクリップ更新に失敗しました:', err);
          });
        }
      }
    },
    [selectedBookmarkFolder, currentUser, persistFoldersToCloud]
  );

  const visibleBookmarks = useMemo(() => {
    return myBookmarks.filter((b) => {
      const f = (b.folder || '').trim();
      if (selectedBookmarkFolder === 'all') return true;
      if (selectedBookmarkFolder === 'unfiled') return f === '';
      return f === selectedBookmarkFolder;
    });
  }, [myBookmarks, selectedBookmarkFolder]);

  const handleLogout = useCallback(async () => {
    if (!auth) return;
    if (!window.confirm('ログアウトしますか？（クラウド同期が停止します）')) return;
    await signOut(auth);
  }, []);

  return {
    currentUser,
    isAuthReady,
    syncingBookmarks,
    myBookmarks,
    visibleBookmarks,
    bookmarkedIdSet,
    bookmarkedClipIds,
    bookmarkFolders,
    selectedBookmarkFolder,
    setSelectedBookmarkFolder,
    folderDescriptions,
    selectedBookmarkIds,
    dismissingBookmarkIds,
    toggleBookmarkForTarget,
    removeBookmark,
    toggleSelectBookmark,
    toggleSelectAllBookmarks,
    handleBulkRemoveBookmarks,
    updateBookmarkMeta,
    addBookmarkFolder,
    deleteBookmarkFolder,
    handleLogout,
  };
}
