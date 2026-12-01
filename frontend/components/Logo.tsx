/**
 * The Presently gift mark.
 *
 * Inside a link with the `logo` class, the lid (lid, top of the ribbon and bow)
 * pops open on hover: see .logo-lid in globals.css.
 */
export function LogoMark({ className = 'h-7 w-7' }: { className?: string }) {
  return (
    <svg viewBox="0 0 32 32" className={`${className} overflow-visible`} aria-hidden="true">
      <rect x="4" y="12" width="24" height="16" rx="3" className="fill-primary" />
      <rect x="14" y="14" width="4" height="14" className="fill-primary-foreground" opacity="0.85" />
      <g className="logo-lid">
        <rect x="2.5" y="9" width="27" height="6" rx="2" className="fill-primary" />
        <rect x="14" y="9" width="4" height="6" className="fill-primary-foreground" opacity="0.85" />
        <path
          d="M16 9c-2-5-8-6-8-2s5 3 8 2zm0 0c2-5 8-6 8-2s-5 3-8 2z"
          fill="none"
          strokeWidth="2.4"
          strokeLinejoin="round"
          className="stroke-primary"
        />
      </g>
    </svg>
  )
}
