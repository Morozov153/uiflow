import type { SVGProps } from 'react'

export interface IconProps extends SVGProps<SVGSVGElement> {
  size?: number
}

/** App Logo: Two offset rounded squares (strictly from app-icon.html & topbar.html) */
export function AppLogoIcon({ size = 15, strokeWidth = 20, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="36" y="36" width="116" height="116" rx="22" />
      <path d="M104 152v46a22 22 0 0 0 22 22h72a22 22 0 0 0 22-22v-72a22 22 0 0 0-22-22h-46" />
    </svg>
  )
}

/** Splash / Hero App Logo (slightly larger corner radius & stroke=18) */
export function SplashLogoIcon({ size = 56, strokeWidth = 18, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="34" y="34" width="120" height="120" rx="24" />
      <path d="M102 154v44a24 24 0 0 0 24 24h72a24 24 0 0 0 24-24v-72a24 24 0 0 0-24-24h-44" />
    </svg>
  )
}

/** Undo (Phosphor ArrowUUpLeft) */
export function UndoIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="80 136 32 88 80 40" />
      <path d="M80 200h88a56 56 0 0 0 0-112H32" />
    </svg>
  )
}

/** Redo (Phosphor ArrowUUpRight) */
export function RedoIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="176 136 224 88 176 40" />
      <path d="M176 200H88a56 56 0 0 1 0-112h136" />
    </svg>
  )
}

/** AI Guide Sparkle (Phosphor Sparkle) */
export function SparkleIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M128 24l24 72 72 24-72 24-24 72-24-72-72-24 72-24 24-72z" />
    </svg>
  )
}

/** Moon (Phosphor Moon) */
export function MoonIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M216.7 152.6A91.9 91.9 0 0 1 103.4 39.3a92 92 0 1 0 113.3 113.3Z" />
    </svg>
  )
}

/** Sun (Phosphor Sun) */
export function SunIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="128" cy="128" r="56" />
      <line x1="128" y1="36" x2="128" y2="16" />
      <line x1="128" y1="220" x2="128" y2="240" />
      <line x1="62.9" y1="62.9" x2="48.8" y2="48.8" />
      <line x1="193.1" y1="193.1" x2="207.2" y2="207.2" />
      <line x1="36" y1="128" x2="16" y2="128" />
      <line x1="220" y1="128" x2="240" y2="128" />
      <line x1="62.9" y1="193.1" x2="48.8" y2="207.2" />
      <line x1="193.1" y1="62.9" x2="207.2" y2="48.8" />
    </svg>
  )
}

/** Settings (Phosphor GearSix) */
export function GearIcon({ size = 16, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 256 256"
      fill="none"
      stroke="currentColor"
      strokeWidth="18"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="128" cy="128" r="40" />
      <path d="M130.1 224l15.5-24.4a79.8 79.8 0 0 0 24.4-14.1l28.2 6.8 17.8-30.8-20-20.9a81.2 81.2 0 0 0 0-25.2l20-20.9-17.8-30.8-28.2 6.8a79.8 79.8 0 0 0-24.4-14.1L130.1 32h-4.2l-15.5 24.4a79.8 79.8 0 0 0-24.4 14.1l-28.2-6.8L40 94.5l20 20.9a81.2 81.2 0 0 0 0 25.2l-20 20.9 17.8 30.8 28.2-6.8a79.8 79.8 0 0 0 24.4 14.1L125.9 224Z" />
    </svg>
  )
}

/** Window Minimize (−) */
export function WinMinimizeIcon({ size = 12, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="2" y1="6" x2="10" y2="6" />
    </svg>
  )
}

/** Window Restore (two overlapping rounded squares) */
export function WinRestoreIcon({ size = 12, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="2" y="3.5" width="6.5" height="6.5" rx="1" />
      <path d="M3.8 3.5V2.8A1 1 0 0 1 4.8 1.8h4.4a1 1 0 0 1 1 1v4.4a1 1 0 0 1-1 1h-.7" />
    </svg>
  )
}

/** Window Maximize (single rounded square) */
export function WinMaximizeIcon({ size = 12, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="2" y="2" width="8" height="8" rx="1.2" />
    </svg>
  )
}

/** Window Close (✕) */
export function WinCloseIcon({ size = 12, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 12 12"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.3"
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="2.5" y1="2.5" x2="9.5" y2="9.5" />
      <line x1="9.5" y1="2.5" x2="2.5" y2="9.5" />
    </svg>
  )
}

/** Collapse panel upward (⌃‾) */
export function CollapseUpIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4 10 8 6 12 10" />
      <line x1="3" y1="3.5" x2="13" y2="3.5" />
    </svg>
  )
}

/** Expand panel downward (⌄_) */
export function ExpandDownIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4 6 8 10 12 6" />
      <line x1="3" y1="12.5" x2="13" y2="12.5" />
    </svg>
  )
}

/** Page file document icon */
export function FilePageIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M4 2h5.5L13 5.5V14H4a1 1 0 0 1-1-1V3a1 1 0 0 1 1-1Z" />
      <polyline points="9.5 2 9.5 5.5 13 5.5" />
    </svg>
  )
}

/** Desktop screen monitor icon */
export function MonitorIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="1.5" y="2.5" width="13" height="9" rx="1.5" />
      <line x1="5.5" y1="14" x2="10.5" y2="14" />
      <line x1="8" y1="11.5" x2="8" y2="14" />
    </svg>
  )
}

/** Mobile screen smartphone icon */
export function SmartphoneIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="4" y="1.5" width="8" height="13" rx="1.8" />
      <line x1="7" y1="12" x2="9" y2="12" />
    </svg>
  )
}

/** Reusable @include component diamond with center dot */
export function ComponentDiamondIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polygon points="8 1.8 14.2 8 8 14.2 1.8 8" />
      <circle cx="8" cy="8" r="1.5" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** Container / Section frame hash (#) */
export function FrameHashIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="5" y1="2" x2="5" y2="14" />
      <line x1="11" y1="2" x2="11" y2="14" />
      <line x1="2" y1="5" x2="14" y2="5" />
      <line x1="2" y1="11" x2="14" y2="11" />
    </svg>
  )
}

/** Interactive button capsule with center line */
export function ButtonCapsuleIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="1.5" y="4" width="13" height="8" rx="2.5" />
      <line x1="5" y1="8" x2="11" y2="8" />
    </svg>
  )
}

/** Grid / KPI 2x2 rounded squares */
export function Grid2x2Icon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="2" y="2" width="5" height="5" rx="1" />
      <rect x="9" y="2" width="5" height="5" rx="1" />
      <rect x="2" y="9" width="5" height="5" rx="1" />
      <rect x="9" y="9" width="5" height="5" rx="1" />
    </svg>
  )
}

/** Table with header and columns */
export function TableIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <line x1="2" y1="6" x2="14" y2="6" />
      <line x1="2" y1="9.8" x2="14" y2="9.8" />
      <line x1="6.5" y1="6" x2="6.5" y2="13.5" />
    </svg>
  )
}

/** Eye visible */
export function EyeIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z" />
      <circle cx="8" cy="8" r="1.7" />
    </svg>
  )
}

/** Eye hidden */
export function EyeOffIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M2.5 2.5l11 11" />
      <path d="M6.4 4.2A6.8 6.8 0 0 1 8 4c4.1 0 6.5 4 6.5 4a11.3 11.3 0 0 1-2.1 2.4" />
      <path d="M9.6 11.8A6.8 6.8 0 0 1 8 12c-4.1 0-6.5-4-6.5-4a11.3 11.3 0 0 1 2.2-2.5" />
    </svg>
  )
}

/** Isometric Package / Cube (Ready Mockup button in SelectionBar) */
export function CubePackageIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M13.5 5.2 8 2 2.5 5.2v5.6L8 14l5.5-3.2V5.2Z" />
      <polyline points="2.5 5.2 8 8.4 13.5 5.2" />
      <line x1="8" y1="8.4" x2="8" y2="14" />
    </svg>
  )
}

/** Play triangle */
export function PlayIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polygon points="4.5 3 13 8 4.5 13 4.5 3" />
    </svg>
  )
}

/** History ClockCounterClockwise */
export function HistoryClockIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4.5 6.5 2 6.5 2 4" />
      <path d="M4.2 12a5.5 5.5 0 1 0-.1-7.9L2 6.5" />
      <polyline points="8 5 8 8 10.5 9.5" />
    </svg>
  )
}

/** Restore arrow */
export function RestoreArrowIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.6"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4.5 6.5 2 6.5 2 4" />
      <path d="M4.2 12a5.5 5.5 0 1 0-.1-7.9L2 6.5" />
    </svg>
  )
}

/** Clock (Recent projects heading) */
export function ClockIcon({ size = 15, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="8" cy="8" r="6" />
      <polyline points="8 4.5 8 8 10.5 9.5" />
    </svg>
  )
}

/** Folder closed (source code folder) */
export function FolderIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M2 12.5V4a1 1 0 0 1 1-1h3.2l1.5 1.5H13a1 1 0 0 1 1 1v7a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1Z" />
    </svg>
  )
}

/** Folder open (Welcome / Browse button) */
export function FolderOpenIcon({ size = 15, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M2 12.5V4a1 1 0 0 1 1-1h3.2l1.5 1.5H13a1 1 0 0 1 1 1V7" />
      <path d="M2 12.5 3.6 7.5a1 1 0 0 1 1-.7h9.7a.7.7 0 0 1 .7.9l-1.4 4.8H2Z" />
    </svg>
  )
}

/** Image gallery icon (reference folders in From Scratch mode) */
export function ImageRefIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="2" y="2.5" width="12" height="11" rx="1.5" />
      <circle cx="5.8" cy="6" r="1.1" />
      <path d="m14 10.5-3.2-3.2L5 13.5" />
    </svg>
  )
}

/** Globe (AI language combobox) */
export function GlobeIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="8" cy="8" r="6" />
      <ellipse cx="8" cy="8" rx="2.8" ry="6" />
      <line x1="2" y1="8" x2="14" y2="8" />
    </svg>
  )
}

/** Chevron down */
export function ChevronDownIcon({ size = 12, strokeWidth = 1.6, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4 6 8 10 12 6" />
    </svg>
  )
}

/** Chevron up */
export function ChevronUpIcon({ size = 12, strokeWidth = 1.6, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="4 10 8 6 12 10" />
    </svg>
  )
}

/** Chevron right */
export function ChevronRightIcon({ size = 10, strokeWidth = 1.8, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="6 4 10 8 6 12" />
    </svg>
  )
}

/** Search magnifier */
export function SearchIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="7" cy="7" r="4.5" />
      <line x1="10.5" y1="10.5" x2="14" y2="14" />
    </svg>
  )
}

/** Plus */
export function PlusIcon({ size = 14, strokeWidth = 1.7, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="3" y1="8" x2="13" y2="8" />
      <line x1="8" y1="3" x2="8" y2="13" />
    </svg>
  )
}

/** Minus */
export function MinusIcon({ size = 13, strokeWidth = 1.6, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="3" y1="8" x2="13" y2="8" />
    </svg>
  )
}

/** Close X */
export function CloseIcon({ size = 16, strokeWidth = 1.6, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth={strokeWidth}
      strokeLinecap="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="12.5" y1="3.5" x2="3.5" y2="12.5" />
      <line x1="12.5" y1="12.5" x2="3.5" y2="3.5" />
    </svg>
  )
}

/** Checkmark */
export function CheckIcon({ size = 12, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="3 8.5 6.5 12 13 4.5" />
    </svg>
  )
}

/** Copy sheets */
export function CopyIcon({ size = 14, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <rect x="3" y="5.5" width="7.5" height="8" rx="1.4" />
      <path d="M5.5 5.5V3.9a1.4 1.4 0 0 1 1.4-1.4h4.7A1.4 1.4 0 0 1 13 3.9v6.2a1.4 1.4 0 0 1-1.4 1.4h-1.1" />
    </svg>
  )
}

/** Trash bin */
export function TrashIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <line x1="2.5" y1="4" x2="13.5" y2="4" />
      <path d="M12 4v9a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V4" />
      <path d="M6 4V2.5a.5.5 0 0 1 .5-.5h3a.5.5 0 0 1 .5.5V4" />
    </svg>
  )
}

/** Fit all screens corners */
export function FitScreenIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <polyline points="10.5 3 13 3 13 5.5" />
      <polyline points="5.5 13 3 13 3 10.5" />
      <polyline points="13 10.5 13 13 10.5 13" />
      <polyline points="3 5.5 3 3 5.5 3" />
    </svg>
  )
}

/** Help question circle */
export function HelpCircleIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <circle cx="8" cy="8" r="6" />
      <path d="M8 9.2v-.4a1.8 1.8 0 1 0-1.8-1.8" />
      <circle cx="8" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
    </svg>
  )
}

/** Pushpin (Pin / Unpin recent project) */
export function PinIcon({
  size = 13,
  filled = false,
  ...rest
}: IconProps & { filled?: boolean }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill={filled ? 'currentColor' : 'none'}
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M9.8 2.2 13.8 6.2 12.6 7.4 11.4 7 8.8 9.6 9.3 11.6 8.3 12.6 5.6 9.9 2.4 13.1 2.9 12.6 5.6 9.9 3.4 7.7 4.4 6.7 6.4 7.2 9 4.6 8.6 3.4Z" />
    </svg>
  )
}

/** Pencil edit (Edit project card settings) */
export function PencilEditIcon({ size = 13, ...rest }: IconProps) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.45"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      {...rest}
    >
      <path d="M11.3 2.3a1.5 1.5 0 0 1 2.1 2.1L5.8 12l-3.1.8.8-3.1 7.8-7.4Z" />
      <line x1="9.6" y1="4" x2="11.7" y2="6.1" />
    </svg>
  )
}

/** Seamless split slider handle (version-history.html — 32x56px, zero shadow) */
export function SplitHandleSvg(props: SVGProps<SVGSVGElement>) {
  return (
    <svg
      className="uf-split-handle-svg"
      width="32"
      height="56"
      viewBox="0 0 32 56"
      fill="none"
      aria-hidden="true"
      {...props}
    >
      <path d="M15 0 H17 V7 Q17 14 23 16 H9 Q15 14 15 7 Z" fill="currentColor" />
      <path d="M15 56 H17 V49 Q17 42 23 40 H9 Q15 42 15 49 Z" fill="currentColor" />
      <circle cx="16" cy="28" r="14" fill="currentColor" />
      <polyline
        points="14 24.5 10.5 28 14 31.5"
        stroke="var(--artboard-accent-text)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <polyline
        points="18 24.5 21.5 28 18 31.5"
        stroke="var(--artboard-accent-text)"
        strokeWidth="1.8"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  )
}
