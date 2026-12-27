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
const GUEST_DIRTY_KEY = 'nicosuko_guest_bookmarks_dirty_v1';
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

function readLocalBookmarks(): MyBookmark[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = localStorage.getItem(BOOKMARKS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? (parsed as MyBookmark[]) : [];
  } catch {
    return [];
  }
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

  // 同ブラウザ別タブ間の即時同期（storage イベント）
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorage = (event: StorageEvent) => {
      if (event.key === BOOKMARKS_KEY) {
        setMyBookmarks(readLocalBookmarks());
      } else if (event.key === FOLDERS_KEY && event.newValue) {
        try {
          setBookmarkFolders(sanitizeFolderList(JSON.parse(event.newValue)));
        } catch {
          // ignore
        }
      } else if (event.key === FOLDER_DESCS_KEY && event.newValue) {
        try {
          setFolderDescriptions(sanitizeFolderDescriptions(JSON.parse(event.newValue)));
        } catch {
          // ignore
        }
      }
    };
    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, []);

  // 初回ローカル保存分の即時表示 & Firebase 認証状態監視・即時リアルタイム同期
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const localList = readLocalBookmarks();
      if (localList.length > 0) {
        setMyBookmarks(localList);
      }
    });

    if (!auth || !db) {
      return () => {
        cancelled = true;
      };
    }

    let unsubscribeBookmarks: (() => void) | null = null;
    let unsubscribeFolders: (() => void) | null = null;

    const unsubscribeAuth = onAuthStateChanged(auth, (user) => {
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
        setMyBookmarks(readLocalBookmarks());
        return;
      }

      const firestore = db;
      setSyncingBookmarks(true);
      const userBookmarksCol = collection(firestore, 'users', user.uid, 'bookmarks');

      // 1. まず待ち時間ゼロで onSnapshot を即座に購読開始（他端末・別ブラウザの変更を即反映）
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
          try {
            localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(cloudList));
          } catch {
            // ignore
          }
          setSyncingBookmarks(false);
        },
        (err) => {
          console.error('クラウド同期の監視に失敗しました:', err);
          setSyncingBookmarks(false);
        }
      );

      // 2. 未ログイン中に追加したゲスト保存分がある場合のみクラウドへ統合
      //    （通常ログイン時は古いローカルキャッシュから削除済みスタンプが復活するのを防ぐ）
      try {
        const hasGuestDirty = localStorage.getItem(GUEST_DIRTY_KEY) === '1';
        if (hasGuestDirty) {
          const localList = readLocalBookmarks();
          if (localList.length > 0) {
            getDocs(userBookmarksCol)
              .then(async (existingSnap) => {
                if (cancelled) return;
                const existingIds = new Set(existingSnap.docs.map((d) => d.id));
                const batch = writeBatch(firestore);
                let hasNewToUpload = false;

                localList.forEach((item) => {
                  if (item?.id && !existingIds.has(item.id)) {
                    const ref = doc(firestore, 'users', user.uid, 'bookmarks', item.id);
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
                localStorage.removeItem(GUEST_DIRTY_KEY);
              })
              .catch((err) => {
                console.error('ゲスト保存分の統合に失敗しました:', err);
              });
          } else {
            localStorage.removeItem(GUEST_DIRTY_KEY);
          }
        }
      } catch {
        // ignore storage errors
      }

      // 3. フォルダ一覧・説明文のリアルタイム同期
      let handledInitialFolderSync = false;
      const settingsDocRef = doc(firestore, 'users', user.uid, 'settings', 'ichiniko');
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
      const currentList = bookmarksRef.current;
      const exists = currentList.some((b) => b.id === clipId);

      if (exists) {
        const updated = currentList.filter((b) => b.id !== clipId);
        bookmarksRef.current = updated;
        setMyBookmarks(updated);
        setSelectedBookmarkIds((prev) => prev.filter((id) => id !== clipId));
        try {
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }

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
        const updated = [newBookmark, ...currentList];
        bookmarksRef.current = updated;
        setMyBookmarks(updated);
        try {
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
          if (!currentUser) {
            localStorage.setItem(GUEST_DIRTY_KEY, '1');
          }
        } catch {
          // ignore
        }

        if (currentUser && db) {
          await setDoc(
            doc(db, 'users', currentUser.uid, 'bookmarks', clipId),
            newBookmark
          ).catch(console.error);
        }
      }
    },
    [currentUser]
  );

  const removeBookmark = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      if (dismissingBookmarkIds.includes(id)) return;

      setDismissingBookmarkIds((prev) => [...prev, id]);

      // 他端末への反映を遅らせないため、Firestore 削除は即座に実行
      if (currentUser && db) {
        deleteDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id)).catch(
          console.error
        );
      }

      window.setTimeout(() => {
        setMyBookmarks((prev) => {
          const updated = prev.filter((b) => b.id !== id);
          bookmarksRef.current = updated;
          try {
            localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
          } catch {
            // ignore
          }
          return updated;
        });
        setSelectedBookmarkIds((prev) => prev.filter((i) => i !== id));
        setDismissingBookmarkIds((prev) => prev.filter((i) => i !== id));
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

    // Firestore 削除を即座に発火（他端末へリアルタイム反映）
    if (currentUser && db) {
      const batch = writeBatch(db);
      targetIds.forEach((id) => {
        batch.delete(doc(db!, 'users', currentUser.uid, 'bookmarks', id));
      });
      batch.commit().catch((err) => {
        console.error('クラウド一括削除に失敗しました:', err);
      });
    }

    window.setTimeout(() => {
      setMyBookmarks((prev) => {
        const updated = prev.filter((b) => !targetIds.includes(b.id));
        bookmarksRef.current = updated;
        try {
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }
        return updated;
      });
      setSelectedBookmarkIds([]);
      setDismissingBookmarkIds((prev) => prev.filter((i) => !targetIds.includes(i)));
    }, 300);
  }, [selectedBookmarkIds, currentUser]);

  const updateBookmarkMeta = useCallback(
    async (id: string, patch: Partial<Pick<MyBookmark, 'folder' | 'memo'>>) => {
      let nextItem: MyBookmark | undefined;
      const updated = bookmarksRef.current.map((b) => {
        if (b.id !== id) return b;
        nextItem = { ...b, ...patch };
        return nextItem;
      });
      bookmarksRef.current = updated;
      setMyBookmarks(updated);
      try {
        localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
      } catch {
        // ignore
      }

      if (currentUser && db && nextItem) {
        await setDoc(doc(db, 'users', currentUser.uid, 'bookmarks', id), nextItem, {
          merge: true,
        }).catch(console.error);
      }
    },
    [currentUser]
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

      bookmarksRef.current = updatedBookmarks;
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
