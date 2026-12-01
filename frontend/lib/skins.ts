/**
 * Available skins. The first one is the default.
 *
 * Each name must have matching [data-skin="name"] blocks in app/globals.css.
 * The pre-paint script in app/layout.tsx only accepts names in this list,
 * so removing a name here sends anyone using it back to the default.
 */
export const SKINS = ['classic'] as const

export type Skin = (typeof SKINS)[number]

export const DEFAULT_SKIN: Skin = SKINS[0]

/** localStorage keys shared by the pre-paint script and the React components. */
export const SKIN_STORAGE_KEY = 'skin'
export const THEME_STORAGE_KEY = 'theme'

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
