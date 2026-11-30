// Apply display-only cached state before the first frame. The session watcher
// still verifies the account and owns the controls after the page mounts.
export const portalFirstPaintScript = String.raw`(() => {
  const root = document.documentElement;
  let appearance;
  let user;
  try {
    appearance = localStorage.getItem('vitepress-theme-appearance');
    user = JSON.parse(localStorage.getItem('locode2_store') || '{}')?.user;
  } catch {}

  const bindNavigation = header => {
    let clearPending;
    header.addEventListener('click', event => {
      if (event.defaultPrevented || event.button !== 0 ||
          event.metaKey || event.ctrlKey || event.shiftKey || event.altKey ||
          !(event.target instanceof Element) ||
          matchMedia('(prefers-reduced-motion: reduce)').matches) return;
      const link = event.target.closest('.portal-header__nav a[data-portal-section]');
      if (!link || link.origin !== location.origin || link.target !== '_self' ||
          link.getAttribute('aria-current') === 'page') return;
      const next = link.querySelector('.portal-header__selection');
      if (!next?.animate) return;

      const previous = header.querySelector('[data-portal-pending] .portal-header__selection') ||
        header.querySelector('[aria-current="page"] .portal-header__selection');
      const from = previous?.getBoundingClientRect();
      clearPending?.();
      event.preventDefault();
      header.setAttribute('data-portal-navigating', '');
      link.setAttribute('data-portal-pending', '');

      const to = next.getBoundingClientRect();
      const start = from?.width && to.width
        ? { transform: 'translateX(' + (from.left - to.left) + 'px) scaleX(' + from.width / to.width + ')' }
        : { transform: 'scaleX(.2)', opacity: .4 };
      const animation = next.animate([start, { transform: 'none', opacity: 1 }], {
        duration: 240,
        easing: 'cubic-bezier(.25,.65,.25,1)',
        fill: 'both',
      });

      let finished = false;
      const navigate = () => {
        if (finished) return;
        finished = true;
        clearTimeout(timeout);
        location.assign(link.href);
      };
      const timeout = setTimeout(navigate, 300);
      animation.finished.then(navigate, () => {});
      clearPending = () => {
        finished = true;
        clearTimeout(timeout);
        animation.cancel();
        header.removeAttribute('data-portal-navigating');
        link.removeAttribute('data-portal-pending');
      };
    });
    window.addEventListener('pageshow', event => {
      if (event.persisted) {
        clearPending?.();
        clearPending = undefined;
      }
    });
  };

  const prepare = () => {
    const header = document.getElementById('public-portal-header');
    if (!header || !header.querySelector('.portal-header__appearance')) return false;
    if (header.hasAttribute('data-portal-host')) {
      const path = location.pathname.replace(/\/+$/, '');
      const links = Array.from(header.querySelectorAll('[data-portal-section]'));
      const current = links.find(link => {
        const section = link.dataset.portalSection;
        const href = link.pathname;
        return section !== 'documents' && (path === href ||
          (section === 'specialty' && path.startsWith(href + '/')));
      });
      header.hidden = !current;
      if (!current) return true;
      for (const link of links) {
        if (link === current) link.setAttribute('aria-current', 'page');
        else link.removeAttribute('aria-current');
      }
    }

    const dark = appearance === 'dark' ||
      (appearance !== 'light' && matchMedia('(prefers-color-scheme: dark)').matches);
    root.dataset.portalAppearance = dark ? 'dark' : 'light';
    const toggle = header.querySelector('.portal-header__appearance');
    toggle.setAttribute('aria-checked', String(dark));
    toggle.setAttribute('aria-label', dark ? toggle.dataset.lightLabel : toggle.dataset.darkLabel);
    toggle.hidden = false;

    if (typeof user?.displayName === 'string' && user.displayName) {
      const label = header.querySelector('[data-portal-user-name]');
      label.textContent = user.displayName;
      header.querySelector('[data-portal-user-initial]').textContent = Array.from(user.displayName.trim())[0] || '';
      header.querySelector('[data-portal-user-actions]').hidden = false;
      header.querySelector('[data-portal-login]').hidden = true;
      header.querySelector('[data-portal-register]').hidden = true;
    }

    // Move the underline on the outgoing page so the feedback doesn't depend
    // on the next document starting a View Transition.
    bindNavigation(header);

    // Keep interaction available when a browser captures the outgoing page
    // but fails to reveal the incoming page.
    if ('activeViewTransition' in document) {
      const timeout = setTimeout(() => {
        const pending = document.activeViewTransition;
        if (!pending) return;
        pending.ready.catch(() => {});
        pending.skipTransition();
      }, 750);
      window.addEventListener('pagereveal', event => {
        const stop = () => clearTimeout(timeout);
        if (event.viewTransition) event.viewTransition.finished.then(stop, stop);
        else stop();
      }, { once: true });
    }
    return true;
  };
  if (!prepare()) {
    const observer = new MutationObserver(() => {
      if (prepare()) observer.disconnect();
    });
    observer.observe(root, { childList: true, subtree: true });
  }
})();`;
