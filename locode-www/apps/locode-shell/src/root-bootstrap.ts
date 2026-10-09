import type { ReactNode } from 'react';
import { createRoot, type Root } from 'react-dom/client';

export interface ShellRootBootstrapState {
  root?: Root;
  generation: number;
}

export function invalidateShellRootBootstrap(state: ShellRootBootstrapState): void {
  state.generation += 1;
}

export async function bootstrapShellRoot(
  state: ShellRootBootstrapState,
  container: HTMLElement,
  prepare: () => Promise<void>,
  content: ReactNode,
): Promise<void> {
  const generation = ++state.generation;
  // React Refresh owns updates to the mounted tree; an entry update must not
  // render a new component type before its Refresh family has been updated.
  if (state.root) return;
  try {
    await prepare();
  } catch {
    // Locale bootstrap restores the default Chinese UI on read failure.
  }
  if (generation !== state.generation) return;

  state.root ??= createRoot(container);
  state.root.render(content);
}
