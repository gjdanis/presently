/**
 * The popup: sign in if needed, then pre-fill the item from the current tab and add it.
 */
import { config } from './config'
import { getIdToken, signIn, signOut } from './auth'
import { NotSignedInError, createItem, getGroups, type Group } from './api'
import type { ExtractedProduct } from './extract'
import { parsePrice } from './extract/parse'

// Remember which groups the person shared with last time (this browser only)
const LAST_GROUPS_KEY = 'lastGroupIds'

const $ = <T extends HTMLElement>(id: string) => document.getElementById(id) as T

type View = 'loading' | 'sign-in' | 'add-item' | 'added'

function show(view: View) {
  for (const id of ['loading', 'sign-in', 'add-item', 'added']) $(id).hidden = id !== view
  $('sign-out').hidden = view === 'sign-in' || view === 'loading'
}

function showError(id: string, message: string | null) {
  const el = $(id)
  el.textContent = message ?? ''
  el.hidden = !message
}

// ---------- Sign in / out ----------

$('sign-in').addEventListener('submit', async (event) => {
  event.preventDefault()
  const button = $<HTMLButtonElement>('sign-in-button')
  button.disabled = true
  showError('sign-in-error', null)
  try {
    await signIn($<HTMLInputElement>('email').value.trim(), $<HTMLInputElement>('password').value)
    $<HTMLInputElement>('password').value = ''
    await showAddItem()
  } catch (error) {
    showError('sign-in-error', error instanceof Error ? error.message : "Couldn't sign in.")
  } finally {
    button.disabled = false
  }
})

$('sign-out').addEventListener('click', () => {
  signOut()
  showSignIn()
})

function showSignIn(message?: string) {
  showError('sign-in-error', message ?? null)
  show('sign-in')
  $<HTMLInputElement>('email').focus()
}

// ---------- Add an item ----------

let currentUrl: string | undefined

async function showAddItem() {
  show('loading')
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    const [groups, details] = await Promise.all([getGroups(), readProductDetails(tab)])

    const tabUrl = isHttpUrl(tab?.url) ? tab.url : undefined
    currentUrl = details?.url ?? tabUrl
    $<HTMLInputElement>('name').value = (details?.name ?? tab?.title ?? '').slice(0, 255)
    $<HTMLInputElement>('price').value = details?.price !== undefined ? details.price.toFixed(2) : ''
    $('price-note').hidden = details?.price === undefined
    $<HTMLTextAreaElement>('description').value = ''
    $('link').textContent = currentUrl ? `Link: ${currentUrl}` : 'No link (this page has no web address to save)'
    await renderGroups(groups)

    showError('add-error', null)
    show('add-item')
    $<HTMLInputElement>('name').focus()
  } catch (error) {
    if (error instanceof NotSignedInError) return showSignIn('Please sign in again.')
    show('add-item')
    showError('add-error', error instanceof Error ? error.message : "Couldn't load your groups.")
  }
}

/**
 * Reads the product page with the store extractors (see src/extract). Returns
 * undefined when the page can't be read (e.g. Chrome's own pages); the popup
 * then just uses the tab's title.
 */
async function readProductDetails(tab: chrome.tabs.Tab | undefined): Promise<ExtractedProduct | undefined> {
  if (!tab?.id || !isHttpUrl(tab.url)) return undefined
  try {
    await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ['extract.js'] })
    const [result] = await chrome.scripting.executeScript({
      target: { tabId: tab.id },
      func: () => globalThis.__presentlyExtract?.(),
    })
    return result?.result as ExtractedProduct | undefined
  } catch (error) {
    console.warn('[Presently] could not read the page', error)
    return undefined
  }
}

async function renderGroups(groups: Group[]) {
  const stored = await chrome.storage.local.get(LAST_GROUPS_KEY)
  const last = new Set<string>((stored[LAST_GROUPS_KEY] as string[] | undefined) ?? [])
  // First time: if you're in exactly one group, share with it; otherwise let you choose
  const preselect = (g: Group) => (last.size ? last.has(g.id) : groups.length === 1)

  const container = $('groups')
  container.replaceChildren(
    ...groups.map((group) => {
      const label = document.createElement('label')
      const box = document.createElement('input')
      box.type = 'checkbox'
      box.value = group.id
      box.checked = preselect(group)
      label.append(box, document.createTextNode(group.name))
      return label
    })
  )
  $('no-groups').hidden = groups.length > 0
}

$('add-item').addEventListener('submit', async (event) => {
  event.preventDefault()
  const name = $<HTMLInputElement>('name').value.trim()
  const priceText = $<HTMLInputElement>('price').value.trim()
  const price = priceText ? parsePrice(priceText) : undefined
  if (!name) return showError('add-error', 'Please enter a name.')
  if (priceText && price === undefined) return showError('add-error', 'Please enter a price like 24.99, or leave it blank.')

  const groupIds = Array.from($('groups').querySelectorAll<HTMLInputElement>('input:checked')).map((box) => box.value)
  const button = $<HTMLButtonElement>('add-button')
  button.disabled = true
  showError('add-error', null)
  try {
    await createItem({
      name,
      price,
      url: currentUrl,
      description: $<HTMLTextAreaElement>('description').value.trim() || undefined,
      group_ids: groupIds,
    })
    await chrome.storage.local.set({ [LAST_GROUPS_KEY]: groupIds })
    const shared = groupIds.length === 0 ? 'Only you can see it for now.' : `Shared with ${groupIds.length} group${groupIds.length === 1 ? '' : 's'}.`
    $('added-detail').textContent = `"${name}" is on your wishlist. ${shared}`
    $<HTMLAnchorElement>('open-presently').href = `${config.appUrl}/dashboard/wishlists`
    show('added')
  } catch (error) {
    if (error instanceof NotSignedInError) return showSignIn('Please sign in again.')
    showError('add-error', error instanceof Error ? error.message : "Couldn't add the item. Try again.")
  } finally {
    button.disabled = false
  }
})

function isHttpUrl(url: string | undefined): url is string {
  return !!url && /^https?:\/\//.test(url)
}

// ---------- Start ----------

;(async () => {
  show('loading')
  if (await getIdToken()) await showAddItem()
  else showSignIn()
})()
