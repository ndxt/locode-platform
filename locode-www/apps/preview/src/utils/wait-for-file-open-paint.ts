/** Let the selected tab and its loading state paint before document hydration. */
export function waitForFileOpenPaint(): Promise<void> {
  return new Promise((resolve) => {
    if (typeof requestAnimationFrame !== 'function' || document.hidden) {
      setTimeout(resolve, 0);
      return;
    }
    let frame = 0;
    const finish = () => {
      clearTimeout(fallback);
      cancelAnimationFrame(frame);
      resolve();
    };
    const fallback = setTimeout(finish, 50);
    frame = requestAnimationFrame(() => setTimeout(finish, 0));
  });
}
