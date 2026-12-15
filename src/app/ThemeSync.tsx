"use client";

import { useEffect } from "react";

const STORAGE_KEY = "nicosuko_site_settings_v1";

function applyGlobalTheme() {
  if (typeof window === "undefined" || typeof document === "undefined") return;

  let mode: "system" | "light" | "dark" = "system";
  let vision: "standard" | "mild" | "strong" = "standard";

  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as {
        themeMode?: unknown;
        colorVision?: unknown;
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
  root.style.colorScheme = isDark ? "dark" : "light";
}

export function ThemeSync() {
  useEffect(() => {
    applyGlobalTheme();

    const handleStorage = (event: StorageEvent) => {
      if (event.key === STORAGE_KEY) {
        applyGlobalTheme();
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

  return null;
}