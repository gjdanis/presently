'use client'

import { useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { usePathname } from 'next/navigation'
import { CircleHelp, Gift, LogOut, MessageSquare, Palette, ShoppingBag, Sparkles, UserRound, Users } from 'lucide-react'
import { HelpDialog } from './HelpDialog'
import { FeedbackDialog } from './FeedbackDialog'
import { EditProfileModal } from './EditProfileModal'
import { AppearanceDialog } from './AppearanceDialog'
import { WhatsNewDialog } from './WhatsNewDialog'
import { useAuth } from '@/lib/contexts/AuthContext'
import { shouldShowWhatsNew } from '@/lib/whats-new'
import { LogoMark } from './Logo'

// `tour` marks a tab as a What's New walkthrough target (data-tour), see lib/whats-new.ts
const TABS = [
  { href: '/dashboard/groups', label: 'Groups', icon: Users, isActive: (p: string) => p.startsWith('/dashboard/groups') },
  { href: '/dashboard/wishlists', label: 'Wishlist', icon: Gift, isActive: (p: string) => p.startsWith('/dashboard/wishlists') },
  { href: '/dashboard/shopping', label: 'Shopping', icon: ShoppingBag, isActive: (p: string) => p.startsWith('/dashboard/shopping'), tour: 'shopping' },
]

// Short pause so the page has rendered before the What's New dialog appears
const WHATS_NEW_DELAY_MS = 600

export function DashboardNav({ userName }: { userName: string }) {
  const pathname = usePathname()
  const { signOut, profile } = useAuth()
  const [menuOpen, setMenuOpen] = useState(false)
  const [showHelp, setShowHelp] = useState(false)
  const [showFeedback, setShowFeedback] = useState(false)
  const [showEditProfile, setShowEditProfile] = useState(false)
  const [showAppearance, setShowAppearance] = useState(false)
  const [showWhatsNew, setShowWhatsNew] = useState(false)
  const [currentName, setCurrentName] = useState(userName)
  // The profile (and so the name) can arrive after the nav first renders
  useEffect(() => setCurrentName(userName), [userName])
  const menuRef = useRef<HTMLDivElement>(null)

  // Show What's New once per browser when there's an entry this user hasn't seen
  useEffect(() => {
    if (!shouldShowWhatsNew()) return
    const timer = setTimeout(() => setShowWhatsNew(true), WHATS_NEW_DELAY_MS)
    return () => clearTimeout(timer)
  }, [])

  // Close the account menu on outside click or Escape
  useEffect(() => {
    if (!menuOpen) return
    const onPointer = (e: PointerEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) setMenuOpen(false)
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setMenuOpen(false)
    }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => {
      document.removeEventListener('pointerdown', onPointer)
      document.removeEventListener('keydown', onKey)
    }
  }, [menuOpen])

  const handleSignOut = () => {
    signOut()
    window.location.href = '/'
  }

  const menuItemClass =
    'flex w-full items-center gap-3 rounded-md px-3 py-2 text-left text-sm text-foreground hover:bg-accent'

  return (
    <>
      <nav className="app-nav sticky top-0 z-50 border-b border-border bg-card/90 backdrop-blur">
        <div className="mx-auto flex h-16 max-w-7xl items-center gap-6 px-4 sm:px-6 lg:px-8">
          <Link href="/dashboard" className="logo flex items-center gap-2 rounded-md font-display text-xl font-bold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">
            <LogoMark />
            <span className="logo-text">Presently</span>
          </Link>

          {/* Desktop tabs */}
          <div className="hidden gap-1 md:flex">
            {TABS.map((tab) => {
              const active = tab.isActive(pathname)
              return (
                <Link
                  key={tab.href}
                  href={tab.href}
                  data-tour={tab.tour}
                  aria-current={active ? 'page' : undefined}
                  className={`rounded-lg px-3 py-2 text-sm font-medium transition-colors ${
                    active ? 'text-primary' : 'text-muted-foreground hover:bg-accent hover:text-foreground'
                  }`}
                >
                  {tab.label}
                </Link>
              )
            })}
          </div>

          <div className="ml-auto flex items-center gap-1">
            <button
              onClick={() => setShowHelp(true)}
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="Help"
              title="Help"
            >
              <CircleHelp className="h-5 w-5" />
            </button>
            <button
              onClick={() => setShowAppearance(true)}
              data-tour="appearance"
              className="rounded-lg p-2 text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
              aria-label="Appearance"
              title="Appearance"
            >
              <Palette className="h-5 w-5" />
            </button>

            {/* Account menu */}
            <div className="relative" ref={menuRef}>
              <button
                type="button"
                onClick={() => setMenuOpen((o) => !o)}
                aria-haspopup="menu"
                aria-expanded={menuOpen}
                className="flex items-center gap-2 rounded-full py-1 pl-1 pr-1 text-sm font-medium text-foreground transition-colors hover:bg-accent md:pr-3"
              >
                <span className="avatar h-7 w-7 text-xs">{currentName.charAt(0).toUpperCase() || '?'}</span>
                <span className="hidden max-w-[10rem] truncate md:inline">{currentName}</span>
              </button>
              {menuOpen && (
                <div
                  role="menu"
                  className="card absolute right-0 top-full mt-2 w-56 animate-rise p-1.5 shadow-card-hover"
                >
                  <button role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); setShowEditProfile(true) }}>
                    <UserRound className="h-4 w-4 text-muted-foreground" /> Edit profile
                  </button>
                  <button role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); setShowWhatsNew(true) }}>
                    <Sparkles className="h-4 w-4 text-muted-foreground" /> What&apos;s new
                  </button>
                  <button role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); setShowFeedback(true) }}>
                    <MessageSquare className="h-4 w-4 text-muted-foreground" /> Give feedback
                  </button>
                  <div className="my-1 border-t border-border" />
                  <button role="menuitem" className={menuItemClass} onClick={() => { setMenuOpen(false); handleSignOut() }}>
                    <LogOut className="h-4 w-4 text-muted-foreground" /> Sign out
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      </nav>

      {/* Phone tab bar. app/dashboard/layout.tsx leaves room for it. */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-50 border-t border-border bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="grid grid-cols-3">
          {TABS.map((tab) => {
            const active = tab.isActive(pathname)
            const Icon = tab.icon
            return (
              <Link
                key={tab.href}
                href={tab.href}
                data-tour={tab.tour}
                aria-current={active ? 'page' : undefined}
                className={`flex flex-col items-center gap-0.5 py-2 text-[11px] font-semibold transition-colors ${
                  active ? 'text-primary' : 'text-muted-foreground'
                }`}
              >
                <Icon className={`h-6 w-6 transition-transform duration-200 ease-skin ${active ? '-translate-y-0.5' : ''}`} />
                {tab.label}
              </Link>
            )
          })}
        </div>
      </nav>

      <HelpDialog isOpen={showHelp} onClose={() => setShowHelp(false)} />
      <FeedbackDialog isOpen={showFeedback} onClose={() => setShowFeedback(false)} />
      <AppearanceDialog isOpen={showAppearance} onClose={() => setShowAppearance(false)} />
      <WhatsNewDialog isOpen={showWhatsNew} onClose={() => setShowWhatsNew(false)} />
      <EditProfileModal
        isOpen={showEditProfile}
        onClose={() => setShowEditProfile(false)}
        currentName={currentName}
        currentEmail={profile?.email || ''}
        onUpdate={(newName) => setCurrentName(newName)}
      />
    </>
  )
}
