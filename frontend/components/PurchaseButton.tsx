'use client'

import { useState } from 'react'
import { api } from '@/lib/api'
import { useToast } from '@/components/Toast'

// Requests faster than this finish without ever showing the spinner
const SPINNER_DELAY_MS = 300

type PurchaseButtonProps = {
  itemId: string
  groupId: string
  isPurchased: boolean
  purchasedByMe: boolean
  purchasedByName?: string
  onClaimChange?: (claimed: boolean) => void
}

export function PurchaseButton({
  itemId,
  groupId,
  isPurchased,
  purchasedByMe,
  purchasedByName,
  onClaimChange,
}: PurchaseButtonProps) {
  const [claimed, setClaimed] = useState(purchasedByMe)
  const [isProcessing, setIsProcessing] = useState(false)
  const [showSpinner, setShowSpinner] = useState(false)
  const toast = useToast()

  async function handleTogglePurchase() {
    if (isProcessing) return

    const newClaimedState = !claimed
    const previousClaimedState = claimed

    // Optimistic UI update: change the button and the card together, right away
    setClaimed(newClaimedState)
    onClaimChange?.(newClaimedState)
    setIsProcessing(true)

    // Only show a spinner if the request is slow, so fast responses don't flicker
    const spinnerTimer = setTimeout(() => setShowSpinner(true), SPINNER_DELAY_MS)

    try {
      if (!newClaimedState) {
        // Unclaim the item
        await api.unclaimItem(itemId, groupId)
      } else {
        // Claim the item
        await api.claimItem({ item_id: itemId, group_id: groupId })
      }
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error toggling claim:', error)
      // Revert both the button and the card
      setClaimed(previousClaimedState)
      onClaimChange?.(previousClaimedState)
      toast(newClaimedState ? "Couldn't claim that item. Try again." : "Couldn't unclaim that item. Try again.", { tone: 'error' })
    } finally {
      clearTimeout(spinnerTimer)
      setShowSpinner(false)
      setIsProcessing(false)
    }
  }

  if (isPurchased && !purchasedByMe) {
    return (
      <div className="text-sm text-muted-foreground font-medium">
        ✓ Claimed by {purchasedByName || 'someone else'}
      </div>
    )
  }

  return (
    <button
      onClick={handleTogglePurchase}
      disabled={isProcessing}
      className={`w-full px-4 py-2 rounded-lg font-medium text-sm transition-all duration-200 disabled:cursor-not-allowed ${
        claimed
          ? 'bg-primary hover:opacity-90 text-primary-foreground'
          : 'bg-primary text-primary-foreground hover:opacity-90'
      }`}
    >
      <span className="flex items-center justify-center gap-2">
        {showSpinner && (
          <svg className="animate-spin h-4 w-4" fill="none" viewBox="0 0 24 24">
            <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4" />
            <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z" />
          </svg>
        )}
        <span>{claimed ? "✓ I'm getting this" : 'Claim Item'}</span>
      </span>
    </button>
  )
}
