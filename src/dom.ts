/* Small helpers shared by the screens */
export const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;
export const all = <T extends HTMLElement = HTMLElement>(selector: string) => document.querySelectorAll<T>(selector);
export const num = (n: number) => Math.round(n).toLocaleString('en-GB');

/** Read or write a value in localStorage. Quietly does nothing if storage is unavailable. */
export function mem(key: string, value?: string | number): string | null {
  try {
    if (value === undefined) return localStorage.getItem('var-' + key);
    localStorage.setItem('var-' + key, String(value));
  } catch { /* private mode */ }
  return null;
}

/** A random id of n characters, without look-alike letters */
export const rnd = (n: number) => Array.from(crypto.getRandomValues(new Uint8Array(n)), b => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');
