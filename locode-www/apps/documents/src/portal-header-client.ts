import { buildDocumentPortalLinks } from '../site-path';
import { bindPortalAppearance, type PortalAppearance } from './portal-appearance';
import { bindPortalOverlayScrollbar } from './portal-scrollbar';
import { watchDocumentUser, type DocumentUser } from './portal-session';

export function bindPortalHeader(
  header: HTMLElement,
  base: string,
  options: {
    onUserChange?: (user: DocumentUser | null) => void;
    onLogout?: () => void;
    onAppearanceChange?: (value: PortalAppearance) => void;
  } = {},
) {
  const stopAppearance = bindPortalAppearance(header, options.onAppearanceChange);
  const stopScrollbar = bindPortalOverlayScrollbar();
  const login = header.querySelector<HTMLAnchorElement>('[data-portal-login]')!;
  const register = header.querySelector<HTMLAnchorElement>('[data-portal-register]')!;
  const actions = header.querySelector<HTMLElement>('[data-portal-user-actions]')!;
  const userLabel = header.querySelector<HTMLElement>('[data-portal-user]')!;
  const avatar = userLabel.querySelector('img')!;
  const name = userLabel.querySelector<HTMLElement>('[data-portal-user-name]')!;
  const initial = userLabel.querySelector<HTMLElement>('[data-portal-user-initial]')!;
  const logout = actions.querySelector('button')!;

  const updateLinks = () => {
    const links = buildDocumentPortalLinks(base, window.location);
    login.href = links.login;
    register.href = links.register;
  };
  updateLinks();

  avatar.onload = () => {
    avatar.hidden = false;
  };
  avatar.onerror = () => {
    avatar.hidden = true;
  };
  const session = watchDocumentUser((user) => {
    actions.hidden = user === null;
    login.hidden = register.hidden = user !== null;
    userLabel.title = user?.loginName ?? '';
    name.textContent = user?.displayName ?? '';
    initial.textContent = Array.from(name.textContent.trim())[0] ?? '';
    if (avatar.getAttribute('src') !== (user?.avatarUrl ?? null)) {
      avatar.hidden = true;
      if (user?.avatarUrl) avatar.src = user.avatarUrl;
      else avatar.removeAttribute('src');
    }
    options.onUserChange?.(user);
  });

  let stopped = false;
  logout.onclick = async () => {
    logout.disabled = true;
    try {
      await session.logout();
      if (!stopped) {
        login.focus();
        options.onLogout?.();
      }
    } finally {
      if (!stopped) logout.disabled = false;
    }
  };
  logout.disabled = false;
  return {
    updateLinks,
    stop() {
      stopped = true;
      logout.onclick = avatar.onload = avatar.onerror = null;
      logout.disabled = true;
      session?.stop();
      stopScrollbar();
      stopAppearance();
    },
  };
}
