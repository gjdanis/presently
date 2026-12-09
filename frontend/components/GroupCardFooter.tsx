import { MemberAvatars } from '@/components/MemberAvatars'
import type { Group } from '@/lib/types'

/** Bottom row of a group card: member circles, plus how many items are still up for grabs. */
export function GroupCardFooter({ group }: { group: Group }) {
  const unclaimed = group.unclaimed_count ?? 0
  return (
    <div className="flex items-center justify-between gap-3">
      <MemberAvatars members={group.members} count={group.member_count} />
      {unclaimed > 0 && (
        <span className="text-sm text-muted-foreground whitespace-nowrap">{unclaimed} unclaimed</span>
      )}
    </div>
  )
}
