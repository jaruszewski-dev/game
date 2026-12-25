import type { ReactNode } from 'react';

const ink = 'var(--color-ink)';
const mustard = 'var(--color-mustard)';
const mustardLight = 'var(--color-mustard-light)';
const mustardDark = 'var(--color-mustard-dark)';
const cream = 'var(--color-cream)';
const creamDeep = 'var(--color-cream-deep)';
const red = 'var(--color-red)';
const redLight = 'var(--color-red-light)';
const snow = 'var(--color-snow)';
const snowDeep = 'var(--color-snow-deep)';
const steel = 'var(--color-steel)';

/** Rysunki 32×32. Znaki interfejsu biorą kolor z tekstu, przedmioty mają własne kolory z motywu. */
const DRAWINGS = {
  alert: (
    <>
      <path
        fill="currentColor"
        d="M13.4 4.6 1.9 25a3 3 0 0 0 2.6 4.5h23a3 3 0 0 0 2.6-4.5L18.6 4.6a3 3 0 0 0-5.2 0z"
      />
      <path
        fill="var(--icon-hole, var(--color-cream))"
        d="M14 11h4l-.7 9h-2.6zM14 22.5h4v3.8h-4z"
      />
    </>
  ),
  arrowDown: <path fill="currentColor" d="M12 4h8v12h7L16 29 5 16h7z" />,
  arrowUp: <path fill="currentColor" d="M12 28h8V16h7L16 3 5 16h7z" />,
  check: <path fill="currentColor" d="m3 17 5-5 5.5 5.5L25 5.5l4.5 5L13.5 27z" />,
  chevronDown: <path fill="currentColor" d="m4 11 4-4 8 8 8-8 4 4-12 13z" />,
  close: (
    <path
      fill="currentColor"
      d="m5 9.5 4.5-4.5L16 11.5 22.5 5 27 9.5 20.5 16l6.5 6.5-4.5 4.5-6.5-6.5L9.5 27 5 22.5l6.5-6.5z"
    />
  ),
  lock: (
    <>
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="4"
        d="M9.5 15v-4.5a6.5 6.5 0 0 1 13 0V15"
      />
      <path
        fill="currentColor"
        d="M6 14h20a2 2 0 0 1 2 2v11a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V16a2 2 0 0 1 2-2z"
      />
      <path
        fill="var(--icon-hole, var(--color-cream))"
        d="M16 18a2.5 2.5 0 0 1 1.4 4.6V25.5h-2.8v-2.9A2.5 2.5 0 0 1 16 18z"
      />
    </>
  ),
  mail: (
    <>
      <path fill="currentColor" d="M4 6h24a2 2 0 0 1 2 2v1.5L16 18 2 9.5V8a2 2 0 0 1 2-2z" />
      <path fill="currentColor" d="m2 13 14 8.5L30 13v11a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2z" />
    </>
  ),
  minus: <path fill="currentColor" d="M4 13h24v6H4z" />,
  music: (
    <path
      fill="currentColor"
      d="M11 5.5 27 2v18.5a4.8 4.2 0 1 1-4-4.1V9.6L15 11.4v13.1a4.8 4.2 0 1 1-4-4.1z"
    />
  ),
  musicOff: (
    <>
      <path
        fill="currentColor"
        opacity="0.55"
        d="M11 5.5 27 2v18.5a4.8 4.2 0 1 1-4-4.1V9.6L15 11.4v13.1a4.8 4.2 0 1 1-4-4.1z"
      />
      <path stroke="currentColor" strokeWidth="4" strokeLinecap="round" d="m4 4 24 24" />
    </>
  ),
  sound: (
    <>
      <path fill="currentColor" d="M3 11h6l8-7v24l-8-7H3z" />
      <path
        fill="none"
        stroke="currentColor"
        strokeWidth="3"
        strokeLinecap="round"
        d="M21 11.5a6 6 0 0 1 0 9M24.5 7a12 12 0 0 1 0 18"
      />
    </>
  ),
  soundOff: (
    <>
      <path fill="currentColor" d="M3 11h6l8-7v24l-8-7H3z" />
      <path
        stroke="currentColor"
        strokeWidth="4"
        strokeLinecap="round"
        d="m21.5 12 8 8M29.5 12l-8 8"
      />
    </>
  ),
  pause: <path fill="currentColor" d="M6 4h7v24H6zM19 4h7v24h-7z" />,
  play: <path fill="currentColor" d="M7 3.5v25L28 16z" />,
  plus: <path fill="currentColor" d="M13 4h6v9h9v6h-9v9h-6v-9H4v-6h9z" />,
  user: (
    <>
      <path fill="currentColor" d="M8 11c0-5 3.5-8 8-8s8 3 8 8l1 2.5H7z" />
      <path fill="currentColor" d="M9.5 15h13a6.5 6.5 0 0 1-13 0zM3 30c0-6 5-8 13-8s13 2 13 8z" />
    </>
  ),
  basket: (
    <>
      <path fill="none" stroke={mustardDark} strokeWidth="3" d="M7 16C7 1 25 1 25 16" />
      <circle cx="11.5" cy="13" r="4.5" fill={red} />
      <circle cx="20" cy="12.5" r="5" fill={redLight} />
      <path fill={mustard} d="M2.5 15h27l-3.3 13.5a2 2 0 0 1-2 1.5H7.8a2 2 0 0 1-2-1.5z" />
      <path fill={mustardLight} d="M2.5 15h27l-.9 3.6H3.4z" />
      <path fill={mustardDark} d="M9 21h3v6H9zM14.5 21h3v6h-3zM20 21h3v6h-3z" />
    </>
  ),
  clock: (
    <>
      <circle cx="16" cy="16" r="14" fill={steel} />
      <circle cx="16" cy="16" r="10.8" fill={cream} />
      <path fill="none" stroke={ink} strokeWidth="2.6" strokeLinecap="round" d="M16 9v7l4.5 3" />
      <path stroke={red} strokeWidth="2" d="M16 5.6v2.2M16 24.2v2.2M5.6 16h2.2M24.2 16h2.2" />
    </>
  ),
  coin: (
    <>
      <circle cx="16" cy="17" r="13.5" fill={mustardDark} />
      <circle cx="16" cy="15" r="13.5" fill={mustard} />
      <circle cx="16" cy="15" r="10.5" fill={mustardLight} />
      <path fill={mustardDark} d="m16 7 8 7h-2v7.5H10V14H8z" />
      <path fill={mustardLight} d="M14 16h4v5.5h-4z" />
    </>
  ),
  energy: (
    <>
      <path fill={mustardDark} d="M19.5 2 5 19h8.5L11 31l16-18h-9z" />
      <path fill={mustardLight} d="M18 1.5 5 17.5h8.5l-2 10L25 12.5h-9z" />
    </>
  ),
  house: (
    <>
      <path fill={steel} d="M22 4h4v8h-4z" />
      <path fill={red} d="M5 14h22v15H5z" />
      <path fill={mustardLight} d="M12.5 18h7v7h-7z" />
      <path stroke={red} strokeWidth="1.6" d="M16 18v7M12.5 21.5h7" />
      <path fill={snowDeep} d="M16 4 31 18h-4.5L16 9 5.5 18H1z" />
      <path fill={snow} d="M16 2 31 16h-4.5L16 7 5.5 16H1z" />
    </>
  ),
  seeds: (
    <>
      <path fill={creamDeep} d="M6 8h20l2 20a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2z" />
      <path fill={cream} d="M6 8h20l1.2 12H4.8z" />
      <path fill={red} d="M7 3h18l1 6H6z" />
      <path fill={mustard} d="M16 12c4 3 4 8 0 12-4-4-4-9 0-12z" />
      <path fill={mustardDark} d="M16 12c4 3 4 8 0 12z" />
    </>
  ),
  snowflake: (
    <path
      fill="none"
      stroke="currentColor"
      strokeWidth="3"
      strokeLinecap="round"
      d="M16 3v26M4.7 9.5l22.6 13M27.3 9.5l-22.6 13M12 4.5l4 4 4-4M12 27.5l4-4 4 4M4 14.5l5.5-1.5L8 7.5M28 17.5 22.5 19l1.5 5.5M28 14.5 22.5 13 24 7.5M4 17.5 9.5 19 8 24.5"
    />
  ),
} satisfies Record<string, ReactNode>;

export type IconName = keyof typeof DRAWINGS;
export const ICON_NAMES = Object.keys(DRAWINGS) as IconName[];

type IconProps = {
  name: IconName;
  /** Tylko gdy ikona stoi sama. Obok tekstu jest ozdobą i czytnik ją pomija. */
  label?: string;
  /** Bok w px. */
  size?: number;
};

export function Icon({ name, label, size = 24 }: IconProps) {
  const drawing = DRAWINGS[name];
  const common = { className: 'ui-icon', viewBox: '0 0 32 32', width: size, height: size };

  return label ? (
    <svg {...common} role="img" aria-label={label}>
      {drawing}
    </svg>
  ) : (
    <svg {...common} aria-hidden="true">
      {drawing}
    </svg>
  );
}
