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

const moving = new WeakMap<HTMLElement, { v: number; raf: number }>();
/** Show a number, counting smoothly from whatever the element showed last */
export function tween(el: HTMLElement, to: number, format: (n: number) => string = num, ms = 450) {
  const was = moving.get(el), from = was ? was.v : to;
  if (was) cancelAnimationFrame(was.raf);
  const now = { v: to, raf: 0 };
  moving.set(el, now);
  if (from === to || matchMedia('(prefers-reduced-motion: reduce)').matches) { el.textContent = format(to); return; }
  const t0 = performance.now();
  now.v = from;
  const step = (t: number) => {
    const k = Math.min(1, (t - t0) / ms);
    now.v = k === 1 ? to : from + (to - from) * k;
    el.textContent = format(Math.round(now.v));
    if (k < 1) now.raf = requestAnimationFrame(step);
  };
  now.raf = requestAnimationFrame(step);
}
