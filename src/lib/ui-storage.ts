export const UI_STORAGE_PREFIX = 'groovy';

/**
 * A `localStorage` / `sessionStorage` key: the prefix and each part joined by `:`.
 *
 * `uiStorageKey('theme')` → `'groovy:theme'`
 * `uiStorageKey('view-mode', page)` → `'groovy:view-mode:<page>'`
 *
 * Empty and nullish parts are dropped, so a caller threading an optional segment
 * does not produce a key with an empty slot (`'groovy::theme'`) that would read
 * as a different key from the one it meant.
 */
export function uiStorageKey(...parts: Array<string | null | undefined>): string {
    return [UI_STORAGE_PREFIX, ...parts.filter((p): p is string => !!p && p.length > 0)].join(':');
}

/**
 * A cookie name: the prefix and the name joined by `_`.
 *
 * `uiCookieName('theme')` → `'groovy_theme'`
 *
 * Underscore rather than `:` because a cookie name must be an RFC 6265 token and
 * `:` is a separator there — the same reason `LOCALE_COOKIE` spells itself
 * `groovy_locale` while the storage keys use colons.
 */
export function uiCookieName(name: string): string {
    return `${UI_STORAGE_PREFIX}_${name}`;
}
