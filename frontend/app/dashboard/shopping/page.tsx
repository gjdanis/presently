'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/contexts/AuthContext'
import { DashboardNav } from '@/components/DashboardNav'
import { ConfirmModal } from '@/components/ConfirmModal'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import type { ShoppingListItem } from '@/lib/types'

function formatMoney(amount: number) {
  return `$${amount.toFixed(2)}`
}

function priceOf(item: ShoppingListItem) {
  return item.price ? Number(item.price) : 0
}

function sumPrices(items: ShoppingListItem[]) {
  return items.reduce((sum, item) => sum + priceOf(item), 0)
}

// Remembered per browser, like the group page's other view preferences
const HIDE_BOUGHT_KEY = 'presently_shopping_hide_bought'

/**
 * Everything the current user has claimed, grouped by the person it's for.
 * Only the claimer ever sees this page's data (the API returns only their own claims).
 */
export default function ShoppingListPage() {
  const { isAuthenticated, isLoading, profile } = useAuth()
  const router = useRouter()
  const toast = useToast()
  const [items, setItems] = useState<ShoppingListItem[]>([])
  const [loading, setLoading] = useState(true)
  const [loadFailed, setLoadFailed] = useState(false)
  const [hideBought, setHideBought] = useState(false)
  // The item waiting for the user to confirm unclaiming it
  const [unclaimTarget, setUnclaimTarget] = useState<ShoppingListItem | null>(null)
  const [unclaiming, setUnclaiming] = useState(false)

  // Read the saved preference after mount (localStorage isn't available during server rendering)
  useEffect(() => {
    try {
      setHideBought(localStorage.getItem(HIDE_BOUGHT_KEY) === 'true')
    } catch {
      // Storage unavailable: default to showing everything
    }
  }, [])

  function changeHideBought(hide: boolean) {
    setHideBought(hide)
    try {
      localStorage.setItem(HIDE_BOUGHT_KEY, String(hide))
    } catch {
      // Storage unavailable: the choice still applies for this visit
    }
  }

  useEffect(() => {
    if (!isLoading && !isAuthenticated) {
      router.push('/auth/login')
    }
  }, [isAuthenticated, isLoading, router])

  useEffect(() => {
    if (isAuthenticated) {
      loadShoppingList()
    }
  }, [isAuthenticated])

  async function loadShoppingList() {
    try {
      const data = await api.getShoppingList()
      setItems(data.items)
      setLoadFailed(false)
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error loading shopping list:', error)
      setLoadFailed(true)
    } finally {
      setLoading(false)
    }
  }

  async function toggleBought(item: ShoppingListItem) {
    const bought = !item.bought_at
    const setBoughtAt = (value: string | null) =>
      setItems((prev) => prev.map((i) => (i.item_id === item.item_id ? { ...i, bought_at: value } : i)))

    // Optimistic update, reverted if the save fails
    setBoughtAt(bought ? new Date().toISOString() : null)

    // With bought items hidden, the item vanishes, so offer a way back
    if (bought && hideBought) {
      toast(`Bought "${item.name}"`, {
        action: { label: 'Undo', onClick: () => toggleBought({ ...item, bought_at: new Date().toISOString() }) },
      })
    }

    try {
      await api.setBought(item.item_id, bought)
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error updating bought status:', error)
      setBoughtAt(item.bought_at ?? null)
      toast("Couldn't save that. Try again.", { tone: 'error' })
    }
  }

  // Unclaim after confirmation. Uses the same endpoint as the group page's unclaim.
  async function confirmUnclaim() {
    const item = unclaimTarget
    if (!item) return
    setUnclaiming(true)
    try {
      await api.unclaimItem(item.item_id, item.group_id)
      setItems((prev) => prev.filter((i) => i.item_id !== item.item_id))
      toast(`Unclaimed "${item.name}"`, { action: { label: 'Undo', onClick: () => reclaim(item) } })
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error unclaiming item:', error)
      toast("Couldn't unclaim that. Try again.", { tone: 'error' })
    } finally {
      setUnclaiming(false)
      setUnclaimTarget(null)
    }
  }

  // Undo an unclaim: claim it again in the same group, and restore its Bought tick
  async function reclaim(item: ShoppingListItem) {
    try {
      await api.claimItem({ item_id: item.item_id, group_id: item.group_id })
      if (item.bought_at) await api.setBought(item.item_id, true)
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error reclaiming item:', error)
      toast("Couldn't claim it again. Someone else may have claimed it.", { tone: 'error' })
    }
    // Reload either way so the list matches the server
    await loadShoppingList()
  }

  if (isLoading || loading) {
    return (
      <div className="min-h-screen bg-background">
        <DashboardNav userName={profile?.name || 'User'} />
        <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
          <div className="px-4 py-6 sm:px-0">
            <div className="h-9 w-56 bg-muted rounded animate-pulse mb-6" />
            {[1, 2].map((i) => (
              <div key={i} className="bg-card rounded-lg shadow p-6 mb-6 animate-pulse space-y-3">
                <div className="h-6 bg-muted rounded w-1/4" />
                <div className="h-10 bg-muted rounded" />
                <div className="h-10 bg-muted rounded" />
              </div>
            ))}
          </div>
        </main>
      </div>
    )
  }

  if (!isAuthenticated) {
    return null
  }

  // Group by the person each item is for (the API already sorts by their name)
  const byOwner = new Map<string, { name: string; items: ShoppingListItem[] }>()
  for (const item of items) {
    const entry = byOwner.get(item.owner_id) ?? { name: item.owner_name, items: [] }
    entry.items.push(item)
    byOwner.set(item.owner_id, entry)
  }
  // Totals keep one meaning regardless of the switch: what's left to buy, and what's been bought
  const leftToBuy = sumPrices(items.filter((i) => !i.bought_at))
  const boughtTotal = sumPrices(items.filter((i) => i.bought_at))

  return (
    <div className="min-h-screen bg-background">
      <DashboardNav userName={profile?.name || 'User'} />

      <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          {/* On phones the totals sit under the title; side by side from sm up */}
          <div className="flex flex-col gap-1 mb-4 sm:flex-row sm:justify-between sm:items-baseline sm:gap-4">
            <h1 className="text-3xl font-bold">Shopping List</h1>
            {items.length > 0 && (
              <div className="sm:text-right">
                <p className="text-muted-foreground">
                  <span className="font-semibold text-foreground tabular-nums">{formatMoney(leftToBuy)}</span> left to buy
                </p>
                {boughtTotal > 0 && (
                  <p className="text-sm text-muted-foreground tabular-nums">{formatMoney(boughtTotal)} bought</p>
                )}
              </div>
            )}
          </div>

          {items.length > 0 && !loadFailed && (
            <div className="flex justify-end mb-4">
              <label className="flex items-center gap-3 text-sm text-muted-foreground cursor-pointer">
                <span>Hide bought</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={hideBought}
                  aria-label="Hide bought"
                  onClick={() => changeHideBought(!hideBought)}
                  className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors focus:outline-none focus:ring-2 focus:ring-primary focus:ring-offset-2 ${
                    hideBought ? 'bg-primary' : 'bg-muted'
                  }`}
                >
                  <span
                    className={`inline-block h-4 w-4 transform rounded-full bg-white transition-transform ${
                      hideBought ? 'translate-x-6' : 'translate-x-1'
                    }`}
                  />
                </button>
              </label>
            </div>
          )}

          {loadFailed ? (
            <div className="bg-card rounded-lg shadow p-8 text-center border border-border">
              <p className="text-muted-foreground mb-4">Couldn&apos;t load your shopping list.</p>
              <button
                onClick={() => { setLoading(true); loadShoppingList() }}
                className="px-4 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90"
              >
                Try again
              </button>
            </div>
          ) : items.length === 0 ? (
            <div className="bg-card rounded-lg shadow p-8 text-center border border-border">
              <h3 className="text-lg font-semibold mb-2">Nothing claimed yet</h3>
              <p className="text-muted-foreground mb-4">
                Items you claim in your groups will show up here.
              </p>
              <Link
                href="/dashboard/groups"
                className="inline-block px-4 py-2 bg-primary text-primary-foreground rounded-lg font-medium hover:opacity-90"
              >
                Go to Groups
              </Link>
            </div>
          ) : (
            <div className="space-y-6">
              {Array.from(byOwner.entries()).map(([ownerId, { name, items: ownerItems }]) => {
                const toBuy = ownerItems.filter((i) => !i.bought_at)
                const boughtItems = ownerItems.filter((i) => i.bought_at)
                const allBought = toBuy.length === 0
                // Still-to-buy first, bought at the bottom; or only still-to-buy when hiding
                const visibleItems = hideBought ? toBuy : [...toBuy, ...boughtItems]
                return (
                  <section key={ownerId} className="bg-card rounded-lg shadow border border-border">
                    <div
                      className={`flex justify-between items-baseline gap-4 px-4 pt-5 sm:px-6 ${
                        visibleItems.length > 0 ? 'pb-3' : 'pb-5'
                      }`}
                    >
                      <h2 className="text-xl font-semibold">{name}</h2>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {allBought
                          ? 'All bought'
                          : `${boughtItems.length}/${ownerItems.length} bought · ${formatMoney(sumPrices(toBuy))} left`}
                      </span>
                    </div>
                    {visibleItems.length > 0 && (
                    <ul className="divide-y divide-border">
                      {visibleItems.map((item) => {
                        const bought = !!item.bought_at
                        return (
                          <li key={item.item_id} className="flex items-start gap-4 px-4 py-3 sm:px-6">
                            <input
                              type="checkbox"
                              checked={bought}
                              onChange={() => toggleBought(item)}
                              aria-label={`Bought ${item.name}`}
                              className="mt-0.5 h-5 w-5 shrink-0 cursor-pointer accent-primary"
                            />
                            {/* On phones the price and link sit under the name; side by side from sm up */}
                            <div className="flex-1 min-w-0 sm:flex sm:items-center sm:gap-4">
                              <span
                                className={`block break-words transition-colors sm:flex-1 sm:min-w-0 ${
                                  bought ? 'line-through text-muted-foreground' : 'text-foreground font-medium'
                                }`}
                              >
                                {item.name}
                              </span>
                              <div className="mt-1 flex items-center gap-4 sm:mt-0 sm:shrink-0">
                                  {item.price ? (
                                    <span className={`tabular-nums ${bought ? 'text-muted-foreground' : 'font-semibold'}`}>
                                      {formatMoney(priceOf(item))}
                                    </span>
                                  ) : null}
                                  {item.url && (
                                    <a
                                      href={item.url}
                                      target="_blank"
                                      rel="noopener noreferrer"
                                      className="text-sm text-primary hover:underline inline-flex items-center"
                                    >
                                      View Product
                                      <svg className="w-4 h-4 ml-1" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14" />
                                      </svg>
                                    </a>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => setUnclaimTarget(item)}
                                    aria-label={`Unclaim ${item.name}`}
                                    className="text-sm text-muted-foreground hover:text-destructive"
                                  >
                                    Unclaim
                                  </button>
                                </div>
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                    )}
                  </section>
                )
              })}
            </div>
          )}
        </div>
      </main>

      <ConfirmModal
        isOpen={!!unclaimTarget}
        onClose={() => setUnclaimTarget(null)}
        onConfirm={confirmUnclaim}
        title="Unclaim item"
        message={
          unclaimTarget
            ? `"${unclaimTarget.name}" will come off your list, and others in ${unclaimTarget.group_name} will be able to claim it.`
            : ''
        }
        confirmLabel="Unclaim"
        variant="danger"
        loading={unclaiming}
      />
    </div>
  )
}
