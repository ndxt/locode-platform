let activeScrollbarCount = 0;

/**
 * Mounts a thin, zero-layout-width floating scrollbar that auto-hides when idle.
 */
export function bindPortalOverlayScrollbar(): () => void {
  if (
    typeof window === 'undefined' ||
    typeof document === 'undefined' ||
    !document.body ||
    (typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches)
  ) {
    return () => {};
  }

  activeScrollbarCount += 1;
  document.documentElement.dataset.portalOverlayScrollbar = 'true';

  const track = document.createElement('div');
  track.className = 'portal-overlay-scrollbar';
  track.setAttribute('aria-hidden', 'true');
  track.hidden = true;

  const thumb = document.createElement('div');
  thumb.className = 'portal-overlay-scrollbar__thumb';
  track.appendChild(thumb);
  document.body.appendChild(track);

  let raf = 0;
  let hideTimer: number | undefined;
  let dragging = false;
  let hovering = false;
  let startY = 0;
  let startScrollTop = 0;
  let stopped = false;

  const getGeometry = () => {
    const doc = document.documentElement;
    const viewport = window.innerHeight;
    const scrollHeight = doc.scrollHeight;
    const maxScroll = Math.max(0, scrollHeight - viewport);
    const trackHeight = track.clientHeight || Math.max(0, viewport - 8);
    const thumbHeight =
      scrollHeight > 0
        ? Math.min(trackHeight, Math.max(36, Math.round((viewport / scrollHeight) * trackHeight)))
        : 0;
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    return { maxScroll, trackHeight, thumbHeight, maxThumbTop };
  };

  const sync = () => {
    raf = 0;
    if (stopped) return;
    const { maxScroll, thumbHeight, maxThumbTop } = getGeometry();
    if (maxScroll <= 1) {
      track.hidden = true;
      delete track.dataset.visible;
      return;
    }
    track.hidden = false;
    const ratio = Math.min(1, Math.max(0, window.scrollY / maxScroll));
    thumb.style.height = `${thumbHeight}px`;
    thumb.style.transform = `translate3d(0, ${Math.round(ratio * maxThumbTop)}px, 0)`;
  };

  const scheduleSync = () => {
    if (!raf && !stopped) {
      raf = requestAnimationFrame(sync);
    }
  };

  const clearHideTimer = () => {
    if (hideTimer !== undefined) {
      window.clearTimeout(hideTimer);
      hideTimer = undefined;
    }
  };

  const reveal = () => {
    if (stopped || track.hidden) return;
    track.dataset.visible = 'true';
    clearHideTimer();
    hideTimer = window.setTimeout(() => {
      hideTimer = undefined;
      if (!dragging && !hovering) {
        delete track.dataset.visible;
      }
    }, 900);
  };

  const onScroll = () => {
    scheduleSync();
    reveal();
  };

  const onPointerEnter = () => {
    hovering = true;
    sync();
    if (!track.hidden) {
      track.dataset.visible = 'true';
    }
    clearHideTimer();
  };

  const onPointerLeave = () => {
    hovering = false;
    if (!dragging) {
      reveal();
    }
  };

  const onPointerDown = (event: PointerEvent) => {
    if (event.button !== 0 || track.hidden) return;
    event.preventDefault();
    dragging = true;
    track.dataset.dragging = 'true';
    track.dataset.visible = 'true';
    clearHideTimer();
    track.setPointerCapture?.(event.pointerId);

    const { maxScroll, thumbHeight, maxThumbTop } = getGeometry();
    if (event.target !== thumb && maxThumbTop > 0 && maxScroll > 0) {
      const trackRect = track.getBoundingClientRect();
      const targetThumbTop = Math.min(
        maxThumbTop,
        Math.max(0, event.clientY - trackRect.top - thumbHeight / 2),
      );
      const jumpScrollTop = (targetThumbTop / maxThumbTop) * maxScroll;
      window.scrollTo({ top: jumpScrollTop, behavior: 'instant' });
      sync();
    }
    startY = event.clientY;
    startScrollTop = window.scrollY;
  };

  const onPointerMove = (event: PointerEvent) => {
    if (!dragging) return;
    const { maxScroll, maxThumbTop } = getGeometry();
    if (maxScroll <= 0 || maxThumbTop <= 0) return;
    const deltaY = event.clientY - startY;
    const nextTop = Math.min(
      maxScroll,
      Math.max(0, startScrollTop + (deltaY / maxThumbTop) * maxScroll),
    );
    window.scrollTo({ top: nextTop, behavior: 'instant' });
  };

  const finishDrag = (event: PointerEvent) => {
    if (!dragging) return;
    dragging = false;
    delete track.dataset.dragging;
    if (track.hasPointerCapture?.(event.pointerId)) {
      track.releasePointerCapture(event.pointerId);
    }
    reveal();
  };

  const resizeObserver =
    typeof ResizeObserver === 'function' ? new ResizeObserver(scheduleSync) : undefined;
  resizeObserver?.observe(document.documentElement);
  resizeObserver?.observe(document.body);

  window.addEventListener('scroll', onScroll, { passive: true });
  window.addEventListener('resize', scheduleSync, { passive: true });
  track.addEventListener('pointerenter', onPointerEnter);
  track.addEventListener('pointerleave', onPointerLeave);
  track.addEventListener('pointerdown', onPointerDown);
  track.addEventListener('pointermove', onPointerMove);
  track.addEventListener('pointerup', finishDrag);
  track.addEventListener('pointercancel', finishDrag);

  sync();

  return () => {
    if (stopped) return;
    stopped = true;
    if (raf) cancelAnimationFrame(raf);
    clearHideTimer();
    resizeObserver?.disconnect();
    window.removeEventListener('scroll', onScroll);
    window.removeEventListener('resize', scheduleSync);
    track.removeEventListener('pointerenter', onPointerEnter);
    track.removeEventListener('pointerleave', onPointerLeave);
    track.removeEventListener('pointerdown', onPointerDown);
    track.removeEventListener('pointermove', onPointerMove);
    track.removeEventListener('pointerup', finishDrag);
    track.removeEventListener('pointercancel', finishDrag);
    track.remove();
    activeScrollbarCount = Math.max(0, activeScrollbarCount - 1);
    if (activeScrollbarCount === 0) {
      delete document.documentElement.dataset.portalOverlayScrollbar;
    }
  };
}
