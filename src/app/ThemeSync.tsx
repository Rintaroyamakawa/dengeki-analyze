"use client";

import { useEffect, useRef } from "react";
import {
  FIREBASE_ACTIVATE_EVENT,
  FIREBASE_AUTH_HINT_KEY,
  hasExistingFirebaseSession,
  isFirebaseConfigured,
  loadFirebaseClient,
  markFirebaseAuthHint,
} from "@/lib/firebaseLazy";
import { syncPushSubscription } from "@/lib/pushSubscription";
import {
  DEFAULT_UI_STYLE,
  normalizeSfxVolume,
  normalizeUiStyle,
  type UiStyle,
} from "@/lib/settings";

const STORAGE_KEY = "nicosuko_site_settings_v1";

type RemoteSettingsDoc = {
  themeMode?: unknown;
  colorVision?: unknown;
  uiStyle?: unknown;
  defaultSortOrder?: unknown;
  defaultShowTsLine?: unknown;
  defaultShowChatLine?: unknown;
  showIchinikoCard?: unknown;
  ichinikoNotifyEnabled?: unknown;
  ichinikoNotifyHour?: unknown;
  ichinikoNotifyMinute?: unknown;
  ichinikoNotifyTime?: unknown;
  ichinikoCustomTimeEnabled?: unknown;
  sfxVolume?: unknown;
};

function applyGlobalTheme() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  let mode: "system" | "light" | "dark" = "system";
  let vision: "standard" | "mild" | "strong" = "standard";
  let uiStyle: UiStyle = DEFAULT_UI_STYLE;

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        themeMode?: unknown;
        colorVision?: unknown;
        uiStyle?: unknown;
      };
      if (
        parsed.themeMode === "light" ||
        parsed.themeMode === "dark" ||
        parsed.themeMode === "system"
      ) {
        mode = parsed.themeMode;
      }
      if (
        parsed.colorVision === "standard" ||
        parsed.colorVision === "mild" ||
        parsed.colorVision === "strong"
      ) {
        vision = parsed.colorVision;
      } else if (parsed.colorVision === "cud") {
        vision = "strong";
      }
      if (parsed.uiStyle !== undefined) {
        uiStyle = normalizeUiStyle(parsed.uiStyle);
      }
    }
  } catch {
    // 読み込み失敗時はデフォルト維持
  }

  const prefersDark =
    window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDark = mode === "dark" || (mode === "system" && prefersDark);

  const root = document.documentElement;
  root.classList.toggle("dark", isDark);
  root.classList.toggle("cud-mode", vision !== "standard");
  root.dataset.theme = isDark ? "dark" : "light";
  root.dataset.themeMode = mode;
  root.dataset.colorVision = vision;
  root.dataset.uiStyle = uiStyle;
  root.style.colorScheme = isDark ? "dark" : "light";

  // ブラウザタブのアイコンを最新バージョンへ同期
  try {
    const targetHref = "/icon-48.png?v=5";
    let link = document.getElementById("nico-dynamic-favicon") as HTMLLinkElement | null;
    if (!link) {
      link = document.createElement("link");
      link.id = "nico-dynamic-favicon";
      link.rel = "icon";
      link.type = "image/png";
      link.sizes = "48x48";
      document.head.appendChild(link);
    }
    if (link.getAttribute("href") !== targetHref) {
      link.setAttribute("href", targetHref);
    }
  } catch {
    // ignore favicon update errors
  }
}

function mergeRemoteSettingsIntoLocalStorage(remote: RemoteSettingsDoc): {
  changed: boolean;
  notifyEnabled: boolean | null;
  notifyHour: number;
  notifyMinute: number;
} {
  let current: Record<string, unknown> = {};
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object") {
        current = parsed as Record<string, unknown>;
      }
    }
  } catch {
    current = {};
  }

  const next: Record<string, unknown> = { ...current };

  if (
    remote.themeMode === "light" ||
    remote.themeMode === "dark" ||
    remote.themeMode === "system"
  ) {
    next.themeMode = remote.themeMode;
  }
  if (
    remote.colorVision === "standard" ||
    remote.colorVision === "mild" ||
    remote.colorVision === "strong"
  ) {
    next.colorVision = remote.colorVision;
  } else if (remote.colorVision === "cud") {
    next.colorVision = "strong";
  }
  if (remote.uiStyle !== undefined) {
    next.uiStyle = normalizeUiStyle(remote.uiStyle);
  }
  if (
    remote.defaultSortOrder === "newest" ||
    remote.defaultSortOrder === "oldest" ||
    remote.defaultSortOrder === "timestamps"
  ) {
    next.defaultSortOrder = remote.defaultSortOrder;
  }
  if (typeof remote.defaultShowTsLine === "boolean") {
    next.defaultShowTsLine = remote.defaultShowTsLine;
  }
  if (typeof remote.defaultShowChatLine === "boolean") {
    next.defaultShowChatLine = remote.defaultShowChatLine;
  }
  if (typeof remote.showIchinikoCard === "boolean") {
    next.showIchinikoCard = remote.showIchinikoCard;
  }
  if (typeof remote.ichinikoNotifyEnabled === "boolean") {
    next.ichinikoNotifyEnabled = remote.ichinikoNotifyEnabled;
  }

  let notifyHour =
    typeof next.ichinikoNotifyHour === "number" ? next.ichinikoNotifyHour : 21;
  let notifyMinute =
    typeof next.ichinikoNotifyMinute === "number" ? next.ichinikoNotifyMinute : 0;

  if (typeof remote.ichinikoNotifyHour === "number" && Number.isFinite(remote.ichinikoNotifyHour)) {
    notifyHour = Math.min(23, Math.max(0, Math.floor(remote.ichinikoNotifyHour)));
    next.ichinikoNotifyHour = notifyHour;
  }
  if (
    typeof remote.ichinikoNotifyMinute === "number" &&
    Number.isFinite(remote.ichinikoNotifyMinute)
  ) {
    notifyMinute = Math.min(59, Math.max(0, Math.floor(remote.ichinikoNotifyMinute)));
    next.ichinikoNotifyMinute = notifyMinute;
  }
  if (typeof remote.ichinikoCustomTimeEnabled === "boolean") {
    next.ichinikoCustomTimeEnabled = remote.ichinikoCustomTimeEnabled;
  }
  if (remote.sfxVolume !== undefined) {
    next.sfxVolume = normalizeSfxVolume(remote.sfxVolume);
  }

  const prevSerialized = JSON.stringify(current);
  const nextSerialized = JSON.stringify(next);
  const changed = prevSerialized !== nextSerialized;

  if (changed) {
    try {
      window.localStorage.setItem(STORAGE_KEY, nextSerialized);
    } catch {
      // ignore storage errors
    }
  }

  return {
    changed,
    notifyEnabled:
      typeof remote.ichinikoNotifyEnabled === "boolean"
        ? remote.ichinikoNotifyEnabled
        : null,
    notifyHour,
    notifyMinute,
  };
}

export function ThemeSync() {
  const lastPushSyncKeyRef = useRef<string>("");

  useEffect(() => {
    applyGlobalTheme();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        applyGlobalTheme();
        window.dispatchEvent(new Event("nicosuko-settings-change"));
      }
    };
    const handleCustomTheme = () => {
      applyGlobalTheme();
    };
    const mediaQuery = window.matchMedia
      ? window.matchMedia("(prefers-color-scheme: dark)")
      : null;

    window.addEventListener("storage", handleStorage);
    window.addEventListener("nicosuko-theme-change", handleCustomTheme);
    mediaQuery?.addEventListener("change", applyGlobalTheme);

    return () => {
      window.removeEventListener("storage", handleStorage);
      window.removeEventListener("nicosuko-theme-change", handleCustomTheme);
      mediaQuery?.removeEventListener("change", applyGlobalTheme);
    };
  }, []);

  // 全ページ共通：ログイン中ユーザーのクラウド設定をリアルタイム監視し、別端末・別ブラウザの変更を即時反映
  // 未ログイン閲覧者には Firebase SDK を読み込まず、ログイン済みセッション検出時または連携操作時のみ遅延起動する
  useEffect(() => {
    if (!isFirebaseConfigured) return;

    let cancelled = false;
    let activated = false;
    let unsubscribeAuth: (() => void) | null = null;
    let unsubscribeDoc: (() => void) | null = null;

    const activateFirebaseSync = async () => {
      if (activated || cancelled) return;
      activated = true;

      const fb = await loadFirebaseClient();
      if (!fb || cancelled) return;

      unsubscribeAuth = fb.authMod.onAuthStateChanged(fb.auth, (user) => {
        if (cancelled) return;
        markFirebaseAuthHint(Boolean(user));

        if (unsubscribeDoc) {
          unsubscribeDoc();
          unsubscribeDoc = null;
        }
        lastPushSyncKeyRef.current = "";

        if (!user) return;

        const ref = fb.firestoreMod.doc(fb.db, "users", user.uid, "settings", "ichiniko");
        unsubscribeDoc = fb.firestoreMod.onSnapshot(
          ref,
          (snap) => {
            if (!snap.exists() || snap.metadata.hasPendingWrites) return;
            const remote = snap.data() as RemoteSettingsDoc;
            const merged = mergeRemoteSettingsIntoLocalStorage(remote);

            applyGlobalTheme();
            if (merged.changed) {
              window.dispatchEvent(new Event("nicosuko-settings-change"));
            }

            // トップページ滞在中でも、通知許可済みブラウザの購読時刻をアカウント設定へ自動追従させる
            if (
              merged.notifyEnabled !== null &&
              typeof window !== "undefined" &&
              "Notification" in window &&
              Notification.permission === "granted"
            ) {
              const hh = String(merged.notifyHour).padStart(2, "0");
              const mm = String(merged.notifyMinute).padStart(2, "0");
              const syncKey = `${user.uid}_${merged.notifyEnabled}_${hh}:${mm}`;
              if (lastPushSyncKeyRef.current !== syncKey) {
                lastPushSyncKeyRef.current = syncKey;
                syncPushSubscription({
                  enabled: merged.notifyEnabled,
                  notifyHours: [merged.notifyHour],
                  notifyTime: `${hh}:${mm}`,
                  uid: user.uid,
                  propagateToAllUserDevices: false,
                  markScheduleUpdated: false,
                }).catch((err) =>
                  console.error("バックグラウンドPush購読同期エラー:", err)
                );
              }
            }
          },
          (err) => {
            console.error("グローバル設定同期エラー:", err);
          }
        );
      });
    };

    const handleActivateEvent = () => {
      void activateFirebaseSync();
    };
    const handleStorageActivate = (event: StorageEvent) => {
      if (event.key === FIREBASE_AUTH_HINT_KEY && event.newValue === "1") {
        void activateFirebaseSync();
      }
    };

    window.addEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
    window.addEventListener("storage", handleStorageActivate);

    hasExistingFirebaseSession()
      .then((hasSession) => {
        if (!cancelled && hasSession) {
          void activateFirebaseSync();
        }
      })
      .catch(() => {
        // ignore
      });

    return () => {
      cancelled = true;
      window.removeEventListener(FIREBASE_ACTIVATE_EVENT, handleActivateEvent);
      window.removeEventListener("storage", handleStorageActivate);
      if (unsubscribeAuth) unsubscribeAuth();
      if (unsubscribeDoc) unsubscribeDoc();
    };
  }, []);

  return null;
}
