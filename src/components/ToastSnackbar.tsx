'use client';

export type SnackbarState = {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

type ToastSnackbarProps = {
  snackbar: SnackbarState | null;
  onDismiss: () => void;
};

/**
 * YouTube / Gmail 風の画面下部トースト（Snackbar）。
 * スマホでは下部固定タブバーの上に被らない位置（bottom-20）に表示する。
 */
export default function ToastSnackbar({
  snackbar,
  onDismiss,
}: ToastSnackbarProps) {
  if (!snackbar) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      className="fixed left-1/2 -translate-x-1/2 bottom-[calc(8.25rem+env(safe-area-inset-bottom))] lg:bottom-6 z-[70] w-[min(92vw,440px)] pointer-events-none"
    >
      <div className="nico-snackbar pointer-events-auto flex items-center justify-between gap-3 rounded-xl bg-nico-navy text-white border border-white/15 shadow-xl px-4 py-2.5 text-xs sm:text-sm animate-fadeIn">
        <span className="font-bold leading-snug min-w-0 flex-1">
          {snackbar.message}
        </span>

        <div className="flex items-center gap-1.5 shrink-0">
          {snackbar.actionLabel && snackbar.onAction && (
            <button
              type="button"
              onClick={() => {
                snackbar.onAction?.();
                onDismiss();
              }}
              className="font-extrabold text-nico-sub hover:underline px-2 py-1 rounded-md hover:bg-white/10 transition-colors cursor-pointer whitespace-nowrap"
            >
              {snackbar.actionLabel}
            </button>
          )}
          <button
            type="button"
            onClick={onDismiss}
            aria-label="通知を閉じる"
            className="nico-icon-btn text-white/65 hover:text-white w-6 h-6 flex items-center justify-center rounded-md hover:bg-white/10 transition-colors cursor-pointer"
          >
            ✕
          </button>
        </div>
      </div>
    </div>
  );
}
