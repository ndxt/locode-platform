const APPEARANCE_KEY = 'vitepress-theme-appearance';
const DARK_SCHEME = '(prefers-color-scheme: dark)';

export type PortalAppearance = 'light' | 'dark';

let sessionAppearance: PortalAppearance | undefined;

export function readPortalAppearance(): PortalAppearance {
  try {
    const saved = window.localStorage.getItem(APPEARANCE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {
    if (sessionAppearance) return sessionAppearance;
  }
  return window.matchMedia?.(DARK_SCHEME).matches ? 'dark' : 'light';
}

export function bindPortalAppearance(
  header: HTMLElement,
  onChange?: (value: PortalAppearance) => void,
) {
  const root = document.documentElement;
  const toggle = header.querySelector<HTMLButtonElement>('.portal-header__appearance')!;
  const media = window.matchMedia?.(DARK_SCHEME);
  let appearance = readPortalAppearance();
  const apply = (value: PortalAppearance) => {
    appearance = value;
    const dark = appearance === 'dark';
    const label = (dark ? toggle.dataset.lightLabel : toggle.dataset.darkLabel)!;
    toggle.setAttribute('aria-checked', String(dark));
    toggle.setAttribute('aria-label', label);
    toggle.title = label;
    toggle.hidden = false;
    root.dataset.portalAppearance = appearance;
    onChange?.(appearance);
  };
  const refresh = () => apply(readPortalAppearance());
  const storageChanged = (event: StorageEvent) => {
    if (event.key === APPEARANCE_KEY || event.key === null) refresh();
  };
  toggle.onclick = () => {
    const next = appearance === 'dark' ? 'light' : 'dark';
    try {
      window.localStorage.setItem(APPEARANCE_KEY, next);
    } catch {
      sessionAppearance = next;
    }
    apply(next);
  };
  toggle.disabled = false;
  apply(appearance);
  media?.addEventListener('change', refresh);
  window.addEventListener('storage', storageChanged);
  window.addEventListener('pageshow', refresh);
  return () => {
    media?.removeEventListener('change', refresh);
    window.removeEventListener('storage', storageChanged);
    window.removeEventListener('pageshow', refresh);
    toggle.onclick = null;
    toggle.disabled = true;
    delete root.dataset.portalAppearance;
  };
}
