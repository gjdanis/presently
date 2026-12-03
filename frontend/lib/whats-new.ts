/**
 * The running list of new features shown in the "What's new" dialog, newest first.
 *
 * To announce something: add an entry at the top with a new unique id. Everyone
 * who hasn't seen that id gets the dialog once (per browser) on their next visit.
 *
 * `tourTarget` (optional) names an element marked with data-tour="<name>" that the
 * walkthrough highlights. Leave it off for features with nothing to point at.
 */
export type WhatsNewEntry = {
  id: string
  title: string
  description: string
  tourTarget?: string
  tourCaption?: string
}

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    id: '2026-12-skins',
    title: 'Pick your look',
    description: 'Choose Classic, Ribbon, Sorbet or Fireside, and switch between light and dark mode, all in one place.',
    tourTarget: 'appearance',
    tourCaption: 'Tap here to pick a look (Classic, Ribbon, Sorbet or Fireside) and switch light or dark mode.',
  },
  {
    id: '2026-12-shopping-list',
    title: 'Shopping list',
    description: "Everything you've claimed, grouped by person, with a Bought checkbox to tick off as you go.",
    tourTarget: 'shopping',
    tourCaption: "Everything you've claimed lives here. Tick items off as you buy them.",
  },
]

const SEEN_KEY = 'presently_whats_new_seen'
// The first-visit Help dialog sets this; its absence means a brand-new user (or cleared storage)
const HELP_SEEN_KEY = 'presently_help_seen'

const latestId = () => WHATS_NEW[0]?.id

/**
 * Whether to open the dialog automatically. Brand-new users get the Help dialog
 * instead, so they're marked as up to date rather than shown old news.
 */
export function shouldShowWhatsNew(): boolean {
  try {
    const latest = latestId()
    if (!latest) return false
    if (!localStorage.getItem(HELP_SEEN_KEY)) {
      localStorage.setItem(SEEN_KEY, latest)
      return false
    }
    return localStorage.getItem(SEEN_KEY) !== latest
  } catch {
    // Storage unavailable (private browsing): don't nag on every visit
    return false
  }
}

export function markWhatsNewSeen() {
  try {
    const latest = latestId()
    if (latest) localStorage.setItem(SEEN_KEY, latest)
  } catch {
    // Ignore; worst case the dialog shows again next visit
  }
}
