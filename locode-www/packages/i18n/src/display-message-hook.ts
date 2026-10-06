import { useCallback, useState } from 'react';
import { useCurrentLocale } from './locale-hook';

export type DisplayMessage = string | (() => string);

/** Local chrome remains live without adding locale dependencies to data-loading effects. */
export function useDisplayMessageState(): [string, (message: DisplayMessage) => void] {
  useCurrentLocale();
  const [state, setState] = useState<{ message: DisplayMessage }>({ message: '' });
  const setMessage = useCallback((message: DisplayMessage) => setState({ message }), []);
  return [typeof state.message === 'function' ? state.message() : state.message, setMessage];
}
