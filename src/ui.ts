/** Small DOM helpers shared by all views. */

export const app = document.querySelector<HTMLDivElement>("#app")!;

export function esc(s: string): string {
  return s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

export function $(sel: string): HTMLElement {
  return app.querySelector<HTMLElement>(sel)!;
}

export function on(sel: string, ev: string, fn: (e: Event) => void): void {
  app.querySelectorAll(sel).forEach((el) => el.addEventListener(ev, fn));
}

// Keyboard shortcuts are rebound per view.
let keyHandler: ((e: KeyboardEvent) => void) | null = null;
document.addEventListener("keydown", (e) => keyHandler?.(e));

export function setKeys(handler: ((e: KeyboardEvent) => void) | null): void {
  keyHandler = handler;
}

/** Navigation targets, filled in by main.ts (avoids circular imports). */
export const nav = {
  home: () => {},
  settings: () => {},
  test: (_id: string) => {},
};

/** Timers that belong to the current view; cleared on every navigation. */
const timers = new Set<number>();
export function viewInterval(fn: () => void, ms: number): number {
  const id = window.setInterval(fn, ms);
  timers.add(id);
  return id;
}
export function clearViewInterval(id: number): void {
  clearInterval(id);
  timers.delete(id);
}

export function shell(body: string, opts: { back?: boolean } = {}): void {
  keyHandler = null;
  timers.forEach((id) => clearInterval(id));
  timers.clear();
  app.innerHTML = `
    <header class="top">
      ${opts.back ? `<button class="link" id="nav-back">← Mina prov</button>` : `<span></span>`}
      <button class="logo" id="nav-home">najs<span>.</span></button>
      <button class="link" id="nav-settings">Inställningar</button>
    </header>
    <main>${body}</main>`;
  on("#nav-home", "click", () => nav.home());
  on("#nav-back", "click", () => nav.home());
  on("#nav-settings", "click", () => nav.settings());
  window.scrollTo(0, 0);
}
