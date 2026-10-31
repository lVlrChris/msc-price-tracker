// Small line icons in one style: 20px grid, 1.75 stroke, round caps.
type IconProps = { size?: number }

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
  )
}

export function SearchIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <circle cx="8.5" cy="8.5" r="5.5" />
      <path d="m13 13 4.5 4.5" />
    </Svg>
  )
}

export function ScanIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M6 4.5v11l9-5.5z" fill="currentColor" />
    </Svg>
  )
}

export function WarningIcon(props: IconProps) {
  return (
    <Svg {...props}>
      <path d="M10 3.5 17.5 16.5h-15z" />
      <path d="M10 8.5v3.5" />
      <path d="M10 14.25v.25" />
    </Svg>
  )
}
