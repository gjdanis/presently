/** The few Presently API calls the extension makes. */
import { config } from './config'
import { getIdToken } from './auth'

/** The session is missing or expired: the popup shows the sign-in form. */
export class NotSignedInError extends Error {}

export type Group = { id: string; name: string }

export type NewItem = {
  name: string
  description?: string
  url?: string
  price?: number
  group_ids: string[]
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = await getIdToken()
  if (!token) throw new NotSignedInError()

  const response = await fetch(`${config.apiUrl}${path}`, {
    ...init,
    headers: { ...init.headers, Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
  })
  if (response.status === 401) throw new NotSignedInError()
  if (!response.ok) throw new Error(await errorMessage(response))
  return (await response.json()) as T
}

export async function getGroups(): Promise<Group[]> {
  const data = await request<{ groups: Group[] }>('/groups')
  return data.groups.map((g) => ({ id: g.id, name: g.name }))
}

export async function createItem(item: NewItem): Promise<{ id: string }> {
  // rank 0 matches the website's Add Item page
  return request('/wishlist', { method: 'POST', body: JSON.stringify({ ...item, rank: 0 }) })
}

async function errorMessage(response: Response): Promise<string> {
  try {
    const body = await response.json()
    if (response.status === 422) return 'Some details look invalid. Check the link and price.'
    if (typeof body?.detail === 'string') return body.detail
  } catch {
    // not JSON
  }
  return `Something went wrong (error ${response.status}). Try again.`
}
