/** Shares the ordering guard between the file list and asynchronous attachment pruning. */
export class LatestWorkspaceRefresh {
  private generation = 0;

  async run<T, R>(
    isScopeCurrent: () => boolean,
    read: () => Promise<T>,
    apply: (value: T, isCurrent: () => boolean) => Promise<R> | R,
  ): Promise<R | undefined> {
    if (!isScopeCurrent()) return undefined;
    const generation = ++this.generation;
    const isCurrent = () => generation === this.generation && isScopeCurrent();
    const value = await read();
    if (!isCurrent()) return undefined;
    return await apply(value, isCurrent);
  }
}
