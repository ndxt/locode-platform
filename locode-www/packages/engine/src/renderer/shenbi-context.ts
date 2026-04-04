import { createContext, useContext } from 'react';
import type { ShenbiContextValue } from '../types/contracts';

export const ShenbiContext = createContext<ShenbiContextValue | null>(null);

export function useShenbi(): ShenbiContextValue {
  const ctx = useContext(ShenbiContext);
  if (!ctx) {
    throw new Error('useShenbi must be used within <ShenbiContext>');
  }
  return ctx;
}
