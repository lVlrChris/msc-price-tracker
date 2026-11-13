// Small line icons in one style: 20px grid, 1.75 stroke, round caps.
type IconProps = { size?: number };

function Svg({ size = 18, children }: IconProps & { children: React.ReactNode }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 20 20"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.75"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4.5 4.5" />
    </Svg>
  );
}

export function ScanIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 4.5v11l9-5.5z" fill="currentColor" />
    </Svg>
  );
}

export function WarningIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 3.5 17.5 16.5h-15z" />
      <path d="M10 8.5v3.5" />
      <path d="M10 14.25v.25" />
    </Svg>
  );
}

// The overlay's unsure reading: the app is asking, so you can hover the row and tell it.
export function QuestionIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6.75 7.5a3.25 3.25 0 1 1 5.2 2.6c-1.1.8-1.95 1.5-1.95 2.9" />
      <path d="M10 16.25v.25" />
    </Svg>
  );
}

// Watched items. Outline when off; `filled` (in the text colour) when the item is watched.
export function BellIcon({ filled = false, ...props }: IconProps & { filled?: boolean }) {
  return (
    <Svg {...props}>
      <path
        d="M10 3a4.75 4.75 0 0 0-4.75 4.75v3.75L3.75 14h12.5l-1.5-2.5V7.75A4.75 4.75 0 0 0 10 3z"
        fill={filled ? 'currentColor' : 'none'}
      />
      <path d="M8.25 16.5a1.75 1.75 0 0 0 3.5 0" />
    </Svg>
  );
}

export function CheckIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m4.5 10.5 3.5 3.5 7.5-8" />
    </Svg>
  );
}

// A row the tracker couldn't see this time: an empty, hatched slot.
export function CoveredIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="3.5" y="3.5" width="13" height="13" rx="2" strokeDasharray="2.5 2.5" />
      <path d="m7 13 6-6" />
    </Svg>
  );
}

export function StepIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="10" cy="10" r="6.5" />
    </Svg>
  );
}

export function CloseIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5.5 5.5 9 9M14.5 5.5l-9 9" />
    </Svg>
  );
}

export function RefreshIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M15.5 9.5a5.5 5.5 0 1 1-1.6-3.9" />
      <path d="M15 3v3.5h-3.5" />
    </Svg>
  );
}

// A window with a narrow one against its side: the scan panel attached to the game.
export function AttachIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="2.5" y="4" width="10" height="12" rx="1.5" />
      <rect x="14.5" y="4" width="3" height="12" rx="1" />
    </Svg>
  );
}

export function StopIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <rect x="5.5" y="5.5" width="9" height="9" rx="1.5" fill="currentColor" />
    </Svg>
  );
}

export function BackIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M16 10H4.5" />
      <path d="M9 5 4 10l5 5" />
    </Svg>
  );
}

export function PlusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 4.5v11M4.5 10h11" />
    </Svg>
  );
}

export function MinusIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M4.5 10h11" />
    </Svg>
  );
}

// After a link that opens a list to pick from, rather than acting at once.
export function ChevronDownIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="m5.5 8 4.5 4.5L14.5 8" />
    </Svg>
  );
}
