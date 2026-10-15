const cleaners = new Set<() => void>();

export function registerWebViewCleaner(cleaner: () => void): () => void {
  cleaners.add(cleaner);
  return () => {
    cleaners.delete(cleaner);
  };
}

export function clearRegisteredWebViews(): void {
  for (const cleaner of cleaners) cleaner();
}
