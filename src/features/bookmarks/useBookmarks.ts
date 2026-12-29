'use client';

import { useState, useEffect, useMemo, useCallback, useRef } from 'react';
import type { User } from 'firebase/auth';
import {
  FIREBASE_ACTIVATE_EVENT,
  FIREBASE_AUTH_HINT_KEY,
  getLoadedFirebaseClient,
  hasExistingFirebaseSession,
  isFirebaseConfigured,
  loadFirebaseClient,
  markFirebaseAuthHint,
} from '@/lib/firebaseLazy';
import { detachPushSubscriptionFromUser } from '@/lib/pushSubscription';
import type { MyBookmark } from '@/types/archive';

const BOOKMARKS_KEY = 'my_clip_bookmarks';
const GUEST_DIRTY_KEY = 'nicosuko_guest_bookmarks_dirty_v1';
const FOLDERS_KEY = 'nicosuko_bookmark_folders_v1';
const FOLDER_DESCS_KEY = 'nicosuko_bookmark_folder_descs_v1';
const BATCH_CHUNK_SIZE = 450;

export function clearAccountBookmarkCache(): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.removeItem(BOOKMARKS_KEY);
    localStorage.removeItem(GUEST_DIRTY_KEY);
    localStorage.removeItem(FOLDERS_KEY);
    localStorage.removeItem(FOLDER_DESCS_KEY);
  } catch {
    // ignore
  }
}

export function sanitizeBookmarkList(raw: unknown): MyBookmark[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const cleaned: MyBookmark[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const videoId = typeof obj.videoId === 'string' ? obj.videoId.trim() : '';
    const seconds =
      typeof obj.seconds === 'number' && Number.isFinite(obj.seconds) && obj.seconds >= 0
        ? Math.floor(obj.seconds)
        : -1;
    const time = typeof obj.time === 'string' ? obj.time.trim() : '';
    const label = typeof obj.label === 'string' ? obj.label : '';
    const id =
      typeof obj.id === 'string' && obj.id.trim()
        ? obj.id.trim()
        : videoId && seconds >= 0
        ? `${videoId}_${seconds}`
        : '';
    if (!id || !videoId || seconds < 0 || !time || seen.has(id)) continue;
    seen.add(id);
    cleaned.push({
      id,
      videoId,
      videoTitle:
        typeof obj.videoTitle === 'string' && obj.videoTitle.trim()
          ? obj.videoTitle
          : '無題の配信',
      time,
      seconds,
      label,
      createdAt:
        typeof obj.createdAt === 'string' && obj.createdAt.trim()
          ? obj.createdAt
          : new Date().toLocaleString('ja-JP'),
      createdAtMs:
        typeof obj.createdAtMs === 'number' && Number.isFinite(obj.createdAtMs)
          ? obj.createdAtMs
          : Date.now(),
      ...(typeof obj.folder === 'string' && obj.folder.trim()
        ? { folder: obj.folder.trim() }
        : {}),
      ...(typeof obj.memo === 'string' && obj.memo.trim()
        ? { memo: obj.memo.trim() }
        : {}),
    });
  }
  return cleaned;
}

type FolderSettingsDoc = {
  bookmarkFolders?: unknown;
  folderDescriptions?: unknown;
};

export function sanitizeFolderList(raw: unknown): string[] {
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

export function sanitizeFolderDescriptions(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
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
    return sanitizeBookmarkList(parsed);
  } catch {
    return [];
  }
}

export type BookmarkToastEvent = {
  message: string;
  undoItems?: MyBookmark[];
};

export function useBookmarks(options?: {
  onToast?: (event: BookmarkToastEvent) => void;
}) {
  const onToastRef = useRef(options?.onToast);
  useEffect(() => {
    onToastRef.current = options?.onToast;
  }, [options?.onToast]);
  const [currentUser, setCurrentUser] = useState<User | null>(null);
  const [isAuthReady, setIsAuthReady] = useState(() => !isFirebaseConfigured);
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
      const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
      if (!fb) return;
      try {
        await fb.firestoreMod.setDoc(
          fb.firestoreMod.doc(fb.db, 'users', uid, 'settings', 'ichiniko'),
          {
            bookmarkFolders: nextFolders,
            folderDescriptions: nextDescriptions,
            updatedAtMs: Date.now(),
            updatedAt: fb.firestoreMod.serverTimestamp(),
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
  // 未ログイン閲覧者には Firebase SDK を読み込まず、既存セッション検出時・連携モーダル起動時のみ遅延起動する
  useEffect(() => {
    let cancelled = false;
    Promise.resolve().then(() => {
      if (cancelled) return;
      const localList = readLocalBookmarks();
      if (localList.length > 0) {
        setMyBookmarks(localList);
      }
    });

    if (!isFirebaseConfigured) {
      return () => {
        cancelled = true;
      };
    }

    let activated = false;
    let unsubscribeAuth: (() => void) | null = null;
    let unsubscribeBookmarks: (() => void) | null = null;
    let unsubscribeFolders: (() => void) | null = null;

    const activateFirebase = async () => {
      if (activated || cancelled) return;
      activated = true;

      const fb = await loadFirebaseClient();
      if (!fb || cancelled) {
        if (!cancelled) setIsAuthReady(true);
        return;
      }

      const firestore = fb.db;
      const {
        collection,
        doc,
        onSnapshot,
        writeBatch,
        getDocs,
      } = fb.firestoreMod;

      unsubscribeAuth = fb.authMod.onAuthStateChanged(fb.auth, (user) => {
        if (cancelled) return;
        markFirebaseAuthHint(Boolean(user));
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

        if (!user) {
          setMyBookmarks(readLocalBookmarks());
          try {
            const rawF = localStorage.getItem(FOLDERS_KEY);
            const rawD = localStorage.getItem(FOLDER_DESCS_KEY);
            setBookmarkFolders(sanitizeFolderList(rawF ? JSON.parse(rawF) : []));
            setFolderDescriptions(sanitizeFolderDescriptions(rawD ? JSON.parse(rawD) : {}));
          } catch {
            setBookmarkFolders([]);
            setFolderDescriptions({});
          }
          setSelectedBookmarkFolder('all');
          setSelectedBookmarkIds([]);
          return;
        }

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
                  const toUpload = localList.filter((item) => item?.id && !existingIds.has(item.id));
                  for (let i = 0; i < toUpload.length; i += BATCH_CHUNK_SIZE) {
                    const chunk = toUpload.slice(i, i + BATCH_CHUNK_SIZE);
                    const batch = writeBatch(firestore);
                    chunk.forEach((item) => {
                      const ref = doc(firestore, 'users', user.uid, 'bookmarks', item.id);
                      batch.set(ref, {
                        ...item,
                        createdAtMs: item.createdAtMs ?? Date.now(),
                      });
                    });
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
            setSelectedBookmarkFolder((prev) => {
              if (prev === 'all' || prev === 'unfiled') return prev;
              return cloudFolders.includes(prev) ? prev : 'all';
            });
          },
          (err) => {
            console.error('フォルダ設定のクラウド同期監視エラー:', err);
          }
        );
      });
    };

    const handleActivateEvent = () => {
      void activateFirebase();
    };
    const handleStorageActivate = (event: StorageEvent) => {
      if (event.key === FIREBASE_AUTH_HINT_KEY && event.newValue === '1') {
        void activateFirebase();
      }
    };

    window.addEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
    window.addEventListener('storage', handleStorageActivate);

    hasExistingFirebaseSession()
      .then((hasSession) => {
        if (cancelled) return;
        if (hasSession) {
          void activateFirebase();
        } else {
          setIsAuthReady(true);
        }
      })
      .catch(() => {
        if (!cancelled) setIsAuthReady(true);
      });

    return () => {
      cancelled = true;
      window.removeEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
      window.removeEventListener('storage', handleStorageActivate);
      if (unsubscribeAuth) unsubscribeAuth();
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

  const restoreBookmarks = useCallback(
    async (items: MyBookmark[]) => {
      if (!Array.isArray(items) || items.length === 0) return;
      const existingIds = new Set(bookmarksRef.current.map((b) => b.id));
      const toRestore = items.filter((b) => b?.id && !existingIds.has(b.id));
      if (toRestore.length === 0) return;

      const updated = [...toRestore, ...bookmarksRef.current].sort(
        (a, b) => (b.createdAtMs ?? 0) - (a.createdAtMs ?? 0)
      );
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

      if (currentUser) {
        const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
        if (fb) {
          for (let i = 0; i < toRestore.length; i += BATCH_CHUNK_SIZE) {
            const chunk = toRestore.slice(i, i + BATCH_CHUNK_SIZE);
            const batch = fb.firestoreMod.writeBatch(fb.db);
            chunk.forEach((bm) => {
              batch.set(
                fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', bm.id),
                bm,
                { merge: true }
              );
            });
            await batch.commit().catch(console.error);
          }
        }
      }
    },
    [currentUser]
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
      const existingItem = currentList.find((b) => b.id === clipId);

      if (existingItem) {
        const updated = currentList.filter((b) => b.id !== clipId);
        bookmarksRef.current = updated;
        setMyBookmarks(updated);
        setSelectedBookmarkIds((prev) => prev.filter((id) => id !== clipId));
        try {
          localStorage.setItem(BOOKMARKS_KEY, JSON.stringify(updated));
        } catch {
          // ignore
        }

        if (currentUser) {
          const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
          if (fb) {
            await fb.firestoreMod
              .deleteDoc(
                fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', clipId)
              )
              .catch(console.error);
          }
        }
        onToastRef.current?.({
          message: '切り抜きポイントを解除しました',
          undoItems: [existingItem],
        });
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

        if (currentUser) {
          const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
          if (fb) {
            await fb.firestoreMod
              .setDoc(
                fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', clipId),
                newBookmark
              )
              .catch(console.error);
          }
        }
        onToastRef.current?.({
          message: 'マイ切り抜きポイントに追加しました',
        });
      }
    },
    [currentUser]
  );

  const removeBookmark = useCallback(
    (id: string, e: React.MouseEvent) => {
      e.stopPropagation();
      if (dismissingBookmarkIds.includes(id)) return;
      const targetItem = bookmarksRef.current.find((b) => b.id === id);

      setDismissingBookmarkIds((prev) => [...prev, id]);

      // 他端末への反映を遅らせないため、Firestore 削除は即座に実行
      if (currentUser) {
        const fbPromise = getLoadedFirebaseClient()
          ? Promise.resolve(getLoadedFirebaseClient())
          : loadFirebaseClient();
        fbPromise
          .then((fb) => {
            if (!fb) return;
            return fb.firestoreMod.deleteDoc(
              fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', id)
            );
          })
          .catch(console.error);
      }

      if (targetItem) {
        onToastRef.current?.({
          message: '切り抜きポイントを解除しました',
          undoItems: [targetItem],
        });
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

  const visibleBookmarks = useMemo(() => {
    return myBookmarks.filter((b) => {
      const f = (b.folder || '').trim();
      if (selectedBookmarkFolder === 'all') return true;
      if (selectedBookmarkFolder === 'unfiled') return f === '';
      return f === selectedBookmarkFolder;
    });
  }, [myBookmarks, selectedBookmarkFolder]);

  const visibleBookmarkIdSet = useMemo(
    () => new Set(visibleBookmarks.map((b) => b.id)),
    [visibleBookmarks]
  );

  const visibleSelectedIds = useMemo(
    () => selectedBookmarkIds.filter((id) => visibleBookmarkIdSet.has(id)),
    [selectedBookmarkIds, visibleBookmarkIdSet]
  );

  const handleSelectBookmarkFolder = useCallback((folder: string) => {
    setSelectedBookmarkFolder(folder);
    setSelectedBookmarkIds([]);
  }, []);

  const toggleSelectBookmark = useCallback((id: string) => {
    setSelectedBookmarkIds((prev) =>
      prev.includes(id) ? prev.filter((i) => i !== id) : [...prev, id]
    );
  }, []);

  const toggleSelectAllBookmarks = useCallback(() => {
    const visibleIds = visibleBookmarks.map((b) => b.id);
    if (visibleIds.length === 0) {
      setSelectedBookmarkIds([]);
      return;
    }
    setSelectedBookmarkIds((prev) => {
      const prevSet = new Set(prev);
      const allVisibleSelected = visibleIds.every((id) => prevSet.has(id));
      return allVisibleSelected ? [] : visibleIds;
    });
  }, [visibleBookmarks]);

  const handleBulkRemoveBookmarks = useCallback(() => {
    if (visibleSelectedIds.length === 0) return;
    if (!confirm(`選択した ${visibleSelectedIds.length}件の切り抜きポイントを削除しますか？`)) {
      return;
    }

    const targetIds = [...visibleSelectedIds];
    const removedItems = bookmarksRef.current.filter((b) => targetIds.includes(b.id));
    setDismissingBookmarkIds((prev) => Array.from(new Set([...prev, ...targetIds])));

    if (removedItems.length > 0) {
      onToastRef.current?.({
        message: `${removedItems.length}件の切り抜きポイントを削除しました`,
        undoItems: removedItems,
      });
    }

    // Firestore 削除を即座に発火（500件バッチ上限対策で450件ずつ分割）
    if (currentUser) {
      (async () => {
        const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
        if (!fb) return;
        for (let i = 0; i < targetIds.length; i += BATCH_CHUNK_SIZE) {
          const chunk = targetIds.slice(i, i + BATCH_CHUNK_SIZE);
          const batch = fb.firestoreMod.writeBatch(fb.db);
          chunk.forEach((id) => {
            batch.delete(
              fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', id)
            );
          });
          await batch.commit();
        }
      })().catch((err) => {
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
      setSelectedBookmarkIds((prev) => prev.filter((id) => !targetIds.includes(id)));
      setDismissingBookmarkIds((prev) => prev.filter((i) => !targetIds.includes(i)));
    }, 300);
  }, [visibleSelectedIds, currentUser]);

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

      if (currentUser && nextItem) {
        const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
        if (fb) {
          await fb.firestoreMod
            .setDoc(
              fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', id),
              nextItem,
              { merge: true }
            )
            .catch(console.error);
        }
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
      const itemCount = bookmarksRef.current.filter(
        (b) => (b.folder || '').trim() === targetName
      ).length;
      const confirmMsg =
        itemCount > 0
          ? `ファイル「${targetName}」を削除しますか？（中の ${itemCount}件の切り抜きは「未分類」へ移動され、消えません）`
          : `ファイル「${targetName}」を削除しますか？`;
      if (!window.confirm(confirmMsg)) return;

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
        setSelectedBookmarkIds([]);
      }

      if (currentUser) {
        persistFoldersToCloud(currentUser.uid, nextFolders, nextDescs);
        if (affectedIds.length > 0) {
          (async () => {
            const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
            if (!fb) return;
            for (let i = 0; i < affectedIds.length; i += BATCH_CHUNK_SIZE) {
              const chunk = affectedIds.slice(i, i + BATCH_CHUNK_SIZE);
              const batch = fb.firestoreMod.writeBatch(fb.db);
              for (const clipId of chunk) {
                batch.set(
                  fb.firestoreMod.doc(fb.db, 'users', currentUser.uid, 'bookmarks', clipId),
                  { folder: '' },
                  { merge: true }
                );
              }
              await batch.commit();
            }
          })().catch((err) => {
            console.error('フォルダ削除に伴うクリップ更新に失敗しました:', err);
          });
        }
      }
    },
    [selectedBookmarkFolder, currentUser, persistFoldersToCloud]
  );

  const handleLogout = useCallback(async () => {
    if (!window.confirm('ログアウトしますか？（クラウド同期が停止します）')) return;
    const fb = getLoadedFirebaseClient() ?? (await loadFirebaseClient());
    if (!fb) return;
    await detachPushSubscriptionFromUser();
    clearAccountBookmarkCache();
    markFirebaseAuthHint(false);
    setMyBookmarks([]);
    setBookmarkFolders([]);
    setFolderDescriptions({});
    setSelectedBookmarkFolder('all');
    setSelectedBookmarkIds([]);
    await fb.authMod.signOut(fb.auth);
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
    setSelectedBookmarkFolder: handleSelectBookmarkFolder,
    folderDescriptions,
    selectedBookmarkIds: visibleSelectedIds,
    dismissingBookmarkIds,
    toggleBookmarkForTarget,
    removeBookmark,
    restoreBookmarks,
    toggleSelectBookmark,
    toggleSelectAllBookmarks,
    handleBulkRemoveBookmarks,
    updateBookmarkMeta,
    addBookmarkFolder,
    deleteBookmarkFolder,
    handleLogout,
  };
}
