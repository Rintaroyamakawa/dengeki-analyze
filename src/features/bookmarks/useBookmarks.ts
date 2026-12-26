'use client';

import { useState, useEffect, useMemo, useCallback } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import {
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot,
  writeBatch,
  getDocs,
} from 'firebase/firestore';
import { auth, db } from '@/lib/firebase';
import type { MyBookmark } from '@/types/archive';

const BOOKMARKS_KEY = 'my_clip_bookmarks';
const FOLDERS_KEY = 'nicosuko_bookmark_folders_v1';
const FOLDER_DESCS_KEY = 'nicosuko_bookmark_folder_descs_v1';

export function useBookmarks() {
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(() => !auth || !db);
  const [syncingBookmarks, setSyncingBookmarks] = useState(false);

  const [myBookmarks, setMyBookmarks] = useState<MyBookmark[]>([]);
  const [bookmarkFolders, setBookmarkFolders] = useState<string[]>(() => {
    if (typeof window === 'undefined') return [];
    try {
      const raw = localStorage.getItem(FOLDERS_KEY);
      const parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter((x) => typeof x === 'string') : [];
    } catch {
      return [];
    }
  });
  const [selectedBookmarkFolder, setSelectedBookmarkFolder] = useState<string>('all');
  const [folderDescriptions, setFolderDescriptions] = useState<Record<string, string>>(() => {
    if (typeof window === 'undefined') return {};
    try {
      const raw = localStorage.getItem(FOLDER_DESCS_KEY);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
      return {};
    }
  });
  const [selectedBookmarkIds, setSelectedBookmarkIds] = useState<string[]>([]);
  const [dismissingBookmarkIds, setDismissingBookmarkIds] = useState<string[]>([]);

  // フォルダ一覧・説明の永続化
  useEffect(() => {
    try {
      localStorage.setItem(FOLDERS_KEY, JSON.stringify(bookmarkFolders));
    } catch {
      // ignore storage errors
    }
  }, [bookmarkFolders]);

  useEffect(() => {
    try {
      localStorage.setItem(FOLDER_DESCS_KEY, JSON.stringify(folderDescriptions));
    } catch {
      // ignore storage errors
    }
  }, [folderDescriptions]);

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

    let unsubscribeSnapshot: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, async (user) => {
      if (cancelled) return;
      setCurrentUser(user);
      setIsAuthReady(true);

      if (unsubscribeSnapshot) {
        unsubscribeSnapshot();
        unsubscribeSnapshot = null;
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

      unsubscribeSnapshot = onSnapshot(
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
    });

    return () => {
      cancelled = true;
      unsubscribeAuth();
      if (unsubscribeSnapshot) unsubscribeSnapshot();
    };
  }, []);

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

  const addBookmarkFolder = useCallback((name: string, description: string) => {
    const trimmed = name.trim();
    if (!trimmed) return;
    const descTrimmed = description.trim();
    setBookmarkFolders((prev) => (prev.includes(trimmed) ? prev : [...prev, trimmed]));
    setFolderDescriptions((prev) => ({
      ...prev,
      [trimmed]: descTrimmed,
    }));
    setSelectedBookmarkFolder(trimmed);
  }, []);

  const deleteBookmarkFolder = useCallback(
    (targetName: string) => {
      setBookmarkFolders((prev) => prev.filter((f) => f !== targetName));
      setMyBookmarks((prev) => {
        const updated = prev.map((b) =>
          (b.folder || '').trim() === targetName ? { ...b, folder: '' } : b
        );
        try {
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      if (selectedBookmarkFolder === targetName) {
        setSelectedBookmarkFolder('all');
      }
    },
    [selectedBookmarkFolder]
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
