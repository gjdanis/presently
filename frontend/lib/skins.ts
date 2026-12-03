/**
 * Available skins. The first one is the default.
 *
 * Each name must have matching [data-skin="name"] blocks in app/globals.css.
 * The pre-paint script in app/layout.tsx only accepts names in this list,
 * so removing a name here sends anyone using it back to the default.
 *
 * The choice is stored per browser in localStorage (not on the profile yet).
 */
export const SKINS = ['classic', 'ribbon', 'sorbet', 'fireside'] as const

export type Skin = (typeof SKINS)[number]

export const DEFAULT_SKIN: Skin = SKINS[0]

/** What the Appearance picker shows for each skin. Swatches are the light-mode colors. */
export const SKIN_DETAILS: Record<Skin, { name: string; description: string; swatches: string[] }> = {
  classic: {
    name: 'Classic',
    description: 'Clean blue and slate. The default.',
    swatches: ['#2563EB', '#F1F5F9', '#64748B', '#020817'],
  },
  ribbon: {
    name: 'Ribbon',
    description: 'Crisp and festive. Cherry and pine.',
    swatches: ['#D62845', '#1E6B57', '#E9A93B', '#F6F7FA'],
  },
  sorbet: {
    name: 'Sorbet',
    description: 'Soft pastels and rounder corners.',
    swatches: ['#E8577A', '#8466E6', '#2FB08E', '#FFF7F4'],
  },
  fireside: {
    name: 'Fireside',
    description: 'Plum and amber with a friendly serif. Cozy in dark mode.',
    swatches: ['#7A2E8E', '#DB4F74', '#F0A33A', '#1A1120'],
  },
}

/** localStorage keys shared by the pre-paint script and the React components. */
export const SKIN_STORAGE_KEY = 'skin'
export const THEME_STORAGE_KEY = 'theme'

function isSkin(value: string | null | undefined): value is Skin {
  return !!value && (SKINS as readonly string[]).includes(value)
}

/** The skin currently applied to the page. */
export function getCurrentSkin(): Skin {
  if (typeof document === 'undefined') return DEFAULT_SKIN
  const applied = document.documentElement.getAttribute('data-skin')
  return isSkin(applied) ? applied : DEFAULT_SKIN
}

/** Apply a skin right away and remember it in this browser. */
export function applySkin(skin: Skin) {
  document.documentElement.setAttribute('data-skin', skin)
  try {
    localStorage.setItem(SKIN_STORAGE_KEY, skin)
  } catch {
    // Storage can be unavailable (private browsing); the skin still applies for this visit
  }
}

/**
 * Light/dark mode. 'system' follows the device setting and is the default when
 * nothing is saved; choosing light or dark saves it, like the old toggle did.
 */
export type ThemeMode = 'light' | 'dark' | 'system'

export function getThemeMode(): ThemeMode {
  try {
    const saved = localStorage.getItem(THEME_STORAGE_KEY)
    return saved === 'light' || saved === 'dark' ? saved : 'system'
  } catch {
    return 'system'
  }
}

/** Apply a mode right away and remember it in this browser. */
export function applyThemeMode(mode: ThemeMode) {
  const dark =
    mode === 'dark' || (mode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.classList.toggle('dark', dark)
  try {
    if (mode === 'system') localStorage.removeItem(THEME_STORAGE_KEY)
    else localStorage.setItem(THEME_STORAGE_KEY, mode)
  } catch {
    // Storage unavailable; the mode still applies for this visit
  }
}

/**
 * Inline script that runs before first paint. It applies the saved skin and
 * light/dark mode so the page never flashes the wrong look. Any error leaves
 * the server-rendered defaults (Classic, light) in place.
 */
export const prePaintScript = `(function(){try{
var d=document.documentElement;
var skins=${JSON.stringify(SKINS)};
var s=localStorage.getItem('${SKIN_STORAGE_KEY}');
d.setAttribute('data-skin',skins.indexOf(s)>-1?s:'${DEFAULT_SKIN}');
var t=localStorage.getItem('${THEME_STORAGE_KEY}');
if(t==='dark'||(t!=='light'&&window.matchMedia('(prefers-color-scheme: dark)').matches)){d.classList.add('dark')}
}catch(e){}})();`
