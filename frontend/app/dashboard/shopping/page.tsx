'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import Link from 'next/link'
import { useAuth } from '@/lib/contexts/AuthContext'
import { DashboardNav } from '@/components/DashboardNav'
import { useToast } from '@/components/Toast'
import { api } from '@/lib/api'
import type { ShoppingListItem } from '@/lib/types'

function formatMoney(amount: number) {
  return `$${amount.toFixed(2)}`
}

function priceOf(item: ShoppingListItem) {
  return item.price ? Number(item.price) : 0
}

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
    try {
      await api.setBought(item.item_id, bought)
    } catch (error) {
      if (process.env.NODE_ENV === 'development') console.error('Error updating bought status:', error)
      setBoughtAt(item.bought_at ?? null)
      toast("Couldn't save that. Try again.", { tone: 'error' })
    }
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
  const total = items.reduce((sum, item) => sum + priceOf(item), 0)

  return (
    <div className="min-h-screen bg-background">
      <DashboardNav userName={profile?.name || 'User'} />

      <main className="max-w-7xl mx-auto py-6 sm:px-6 lg:px-8">
        <div className="px-4 py-6 sm:px-0">
          <div className="flex justify-between items-baseline gap-4 mb-6">
            <h1 className="text-3xl font-bold">Shopping List</h1>
            {items.length > 0 && (
              <span className="text-muted-foreground">
                Total <span className="font-semibold text-foreground tabular-nums">{formatMoney(total)}</span>
              </span>
            )}
          </div>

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
                const boughtCount = ownerItems.filter((i) => i.bought_at).length
                const subtotal = ownerItems.reduce((sum, i) => sum + priceOf(i), 0)
                return (
                  <section key={ownerId} className="bg-card rounded-lg shadow border border-border">
                    <div className="flex justify-between items-baseline gap-4 px-4 pt-5 pb-3 sm:px-6">
                      <h2 className="text-xl font-semibold">{name}</h2>
                      <span className="text-sm text-muted-foreground tabular-nums">
                        {boughtCount}/{ownerItems.length} bought · {formatMoney(subtotal)}
                      </span>
                    </div>
                    <ul className="divide-y divide-border">
                      {ownerItems.map((item) => {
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
                              {(item.price || item.url) && (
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
                                </div>
                              )}
                            </div>
                          </li>
                        )
                      })}
                    </ul>
                  </section>
                )
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  )
}
