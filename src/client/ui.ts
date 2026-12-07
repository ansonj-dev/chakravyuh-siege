export const reduced: boolean = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;

export const $ = <T extends HTMLElement>(id: string): T => document.getElementById(id) as T;

export function el(tag: string, cls = '', text = ''): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  if (text) e.textContent = text;
  return e;
}
export function btn(label: string, cls: string, on: () => void): HTMLButtonElement {
  const b = el('button', `btn ${cls}`.trim(), label) as HTMLButtonElement;
  b.addEventListener('click', on);
  return b;
}
export const fmtTime = (ms: number): string => {
  const s = Math.floor(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const fmtCountdown = (ms: number): string => {
  const s = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  return `${h}h ${String(m).padStart(2, '0')}m ${String(s % 60).padStart(2, '0')}s`;
};

let toastTimer = 0;
export function toast(t: string): void {
  let n = document.getElementById('toast');
  if (!n) {
    n = el('div');
    n.id = 'toast';
    $('app').appendChild(n);
  }
  n.textContent = t;
  n.classList.remove('hidden');
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => n?.classList.add('hidden'), 2800);
}

/** a big cinematic banner that fades on its own */
export function alertBanner(title: string, sub: string, color: string): void {
  const a = el('div', 'alert');
  a.style.setProperty('--asura', color);
  a.append(el('div', '', title), el('small', '', sub));
  $('app').appendChild(a);
  window.setTimeout(() => a.remove(), 2500);
}

export function modal(content: HTMLElement | null): void {
  const m = $('modal');
  if (!content) return void m.classList.add('hidden');
  m.replaceChildren(content);
  m.setAttribute('role', 'dialog');
  m.setAttribute('aria-modal', 'true');
  m.classList.remove('hidden');
  content.querySelector('button')?.focus({ preventScroll: true });
}
export const pickOne = <T>(a: readonly T[]): T => a[Math.floor(Math.random() * a.length)] as T;

/** a short, polite status line for screen readers and sighted players alike */
let tipTimer = 0;
export type TipKind = 'good' | 'warn' | 'info';
export function tip(kind: TipKind, text: string, ms = 4200): void {
  const host = document.getElementById('guardwrap');
  if (!host) return;
  let n = document.getElementById('tip');
  if (!n) {
    n = el('div');
    n.id = 'tip';
    n.setAttribute('role', 'status');
    n.setAttribute('aria-live', 'polite');
    host.appendChild(n);
  }
  n.className = `tip ${kind}`;
  n.replaceChildren(el('i', '', kind === 'good' ? '✦' : kind === 'warn' ? '!' : '›'), el('span', '', text));
  n.style.animation = 'none';
  void n.offsetWidth;
  n.style.animation = '';
  clearTimeout(tipTimer);
  tipTimer = window.setTimeout(() => n?.classList.add('gone'), ms);
}
export function clearTip(): void {
  document.getElementById('tip')?.classList.add('gone');
}
