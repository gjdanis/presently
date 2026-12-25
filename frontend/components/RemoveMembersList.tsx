'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { ConfirmModal } from '@/components/ConfirmModal'
import type { GroupMember } from '@/lib/types'

type RemoveMembersListProps = {
  groupId: string
  members: GroupMember[]
  currentUserId: string
  onRemoved: () => void
}

// Older API responses used camelCase
function memberIdOf(member: any): string {
  return member.user_id || member.userId
}

function joinNames(names: string[]): string {
  if (names.length <= 1) return names.join('')
  return `${names.slice(0, -1).join(', ')} and ${names[names.length - 1]}`
}

export function RemoveMembersList({ groupId, members, currentUserId, onRemoved }: RemoveMembersListProps) {
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [showConfirm, setShowConfirm] = useState(false)
  const [removing, setRemoving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const selectedMembers = members.filter((m) => selected.has(memberIdOf(m)))
  const selectedNames = selectedMembers.map((m) => m.name)

  function toggle(memberId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(memberId)) next.delete(memberId)
      else next.add(memberId)
      return next
    })
  }

  async function removeSelected() {
    setRemoving(true)
    setError(null)
    // One request per member; collect failures so they stay selected
    const results = await Promise.allSettled(
      selectedMembers.map((m) => api.removeMember(groupId, memberIdOf(m)))
    )
    const failed = selectedMembers.filter((_, i) => results[i].status === 'rejected')
    if (failed.length > 0) {
      if (process.env.NODE_ENV === 'development') console.error('Error removing members:', results)
      setError(`Couldn't remove ${joinNames(failed.map((m) => m.name))}. Try again.`)
    }
    setSelected(new Set(failed.map(memberIdOf)))
    setRemoving(false)
    setShowConfirm(false)
    if (failed.length < selectedMembers.length) onRemoved()
  }

  return (
    <>
      <div className="space-y-3">
        {members.map((member) => {
          const memberId = memberIdOf(member)
          const isSelf = memberId === currentUserId
          const isSelected = selected.has(memberId)
          return (
            <label
              key={memberId}
              className={`flex items-center gap-3 p-3 border rounded-lg ${
                isSelected ? 'border-destructive/50 bg-destructive/5' : 'border-border'
              } ${isSelf ? '' : 'cursor-pointer'} ${!isSelf && !isSelected ? 'hover:bg-muted/50' : ''}`}
            >
              {/* You can't remove yourself: keep the space so rows line up */}
              <span className="flex h-5 w-5 shrink-0 items-center justify-center">
                {!isSelf && (
                  <input
                    type="checkbox"
                    checked={isSelected}
                    onChange={() => toggle(memberId)}
                    disabled={removing}
                    aria-label={`Select ${member.name}`}
                    className="h-5 w-5 accent-destructive cursor-pointer"
                  />
                )}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">
                  {member.name}
                  {isSelf && <span className="text-muted-foreground font-normal"> (you)</span>}
                </span>
                <span className="block truncate text-sm text-muted-foreground">{member.email}</span>
              </span>
              <span
                className={`shrink-0 px-3 py-1 rounded-full text-xs font-medium ${
                  member.role === 'admin' ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground'
                }`}
              >
                {member.role}
              </span>
            </label>
          )
        })}
      </div>

      {error && <p className="text-destructive text-sm mt-4">{error}</p>}

      <div className="mt-4 flex justify-end">
        <button
          type="button"
          onClick={() => setShowConfirm(true)}
          disabled={selected.size === 0 || removing}
          className="w-full sm:w-auto px-4 py-2 bg-destructive hover:opacity-90 text-white rounded-lg text-sm font-medium disabled:opacity-50 disabled:cursor-not-allowed"
        >
          {selected.size === 0 ? 'Remove selected' : `Remove selected (${selected.size})`}
        </button>
      </div>

      <ConfirmModal
        isOpen={showConfirm}
        onClose={() => setShowConfirm(false)}
        onConfirm={removeSelected}
        title={selected.size === 1 ? 'Remove member' : 'Remove members'}
        message={`Are you sure you want to remove ${joinNames(selectedNames)} from this group?`}
        confirmLabel="Remove"
        variant="danger"
        loading={removing}
      />
    </>
  )
}
