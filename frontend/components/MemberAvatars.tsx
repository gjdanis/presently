import type { GroupMemberSummary } from '@/lib/types'

// Show this many circles, then a "+N" circle for the rest
const MAX_SHOWN = 5

// Solid fill: the primary tint layered over the card color, so overlapping
// circles don't show the letters underneath through a see-through tint
const SOLID_TINT = {
  background: 'linear-gradient(hsl(var(--primary) / 0.15), hsl(var(--primary) / 0.15)), hsl(var(--card))',
}

/** First and last initials: "Alice Johnson" -> "AJ", "Cher" -> "C". */
function initials(name: string) {
  const words = name.trim().split(/\s+/).filter(Boolean)
  if (words.length === 0) return '?'
  const first = words[0][0]
  const last = words.length > 1 ? words[words.length - 1][0] : ''
  return (first + last).toUpperCase()
}

/**
 * A row of overlapping initial circles for a group's members (full name on hover).
 * Falls back to "N members" when names aren't available.
 */
export function MemberAvatars({
  members,
  count,
  className = '',
}: {
  members?: GroupMemberSummary[]
  count: number
  className?: string
}) {
  const label = `${count} ${count === 1 ? 'member' : 'members'}`

  if (!members || members.length === 0) {
    return <p className={`text-sm text-muted-foreground ${className}`}>{label}</p>
  }

  const shown = members.slice(0, MAX_SHOWN)
  const extra = count - shown.length
  const names = members.map((m) => m.name).join(', ')

  return (
    <div className={`flex -space-x-1.5 ${className}`} role="img" aria-label={`${label}: ${names}`} title={names}>
      {shown.map((member) => (
        <span
          key={member.user_id}
          title={member.name}
          style={SOLID_TINT}
          className="grid h-8 w-8 place-items-center rounded-full text-[11px] font-semibold text-primary ring-2 ring-card"
        >
          {initials(member.name)}
        </span>
      ))}
      {extra > 0 && (
        <span className="grid h-8 w-8 place-items-center rounded-full bg-muted text-[11px] font-semibold text-muted-foreground ring-2 ring-card">
          +{extra}
        </span>
      )}
    </div>
  )
}
