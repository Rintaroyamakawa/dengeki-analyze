'use client';

type ToggleSwitchProps = {
  checked: boolean;
  onChange: (next: boolean) => void;
  disabled?: boolean;
  ariaLabel: string;
  id?: string;
};

/**
 * iOS / YouTube 設定画面風のスライド式トグルスイッチ。
 */
export default function ToggleSwitch({
  checked,
  onChange,
  disabled = false,
  ariaLabel,
  id,
}: ToggleSwitchProps) {
  return (
    <button
      id={id}
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={ariaLabel}
      disabled={disabled}
      onClick={() => {
        if (!disabled) onChange(!checked);
      }}
      className={`nico-toggle-switch relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors duration-200 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-nico-sub ${
        disabled ? 'opacity-45 cursor-not-allowed' : 'cursor-pointer'
      } ${
        checked
          ? 'bg-nico-sub border-nico-navy/30'
          : 'bg-nico-navy/20 border-nico-navy/20 dark:bg-white/20 dark:border-white/25'
      }`}
    >
      <span
        aria-hidden="true"
        className={`inline-block h-5 w-5 rounded-full shadow-sm transition-transform duration-200 ${
          checked
            ? 'translate-x-6 bg-nico-navy'
            : 'translate-x-1 bg-white dark:bg-[#F6F3FA]'
        }`}
      />
    </button>
  );
}
