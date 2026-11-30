import type { bindPortalHeader } from '../src/portal-header-client';
import { platformBasePath, resolvePlatformPage } from '../site-path';
import { initHomepageMotion } from './motion';

/** Keep the product homepage static and load the workbench only on its own routes. */
export function openHostEntry(
  hostBase: string,
  start: Record<'workbench' | 'specialty' | 'template', () => Promise<unknown>>,
): void {
  const homepage = document.getElementById('product-homepage');
  const header = document.getElementById('public-portal-header');
  let started: keyof typeof start | undefined;
  let session: ReturnType<typeof bindPortalHeader> | undefined;
  let stopMotion: (() => void) | undefined;

  const openRoute = () => {
    const page = resolvePlatformPage(window.location.pathname, window.location.search, hostBase);
    if (!page) {
      stopMotion?.();
      session?.stop();
      homepage?.remove();
      header?.remove();
      window.location.replace(`${platformBasePath(hostBase).replace(/\/+$/, '')}/404.html`);
      return;
    }
    if (page === 'home') {
      // Going back from React restores the original static document and its styles.
      if (started) {
        window.removeEventListener('popstate', openRoute);
        window.location.reload();
      }
      return;
    }
    const target = page === 'specialty' || page === 'template' ? page : 'workbench';
    if (started === target) return;
    if (started) {
      window.removeEventListener('popstate', openRoute);
      window.location.reload();
      return;
    }
    started = target;
    stopMotion?.();
    session?.stop();
    homepage?.remove();
    if (target === 'workbench') header?.remove();
    void start[target]();
  };

  window.addEventListener('popstate', openRoute);
  openRoute();
  if (!started && homepage?.isConnected) {
    stopMotion = initHomepageMotion(homepage);
    void import('../src/portal-header-client').then(({ bindPortalHeader }) => {
      if (header?.isConnected) session = bindPortalHeader(header, hostBase);
    });
  }
}
