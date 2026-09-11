/**
 * Design-mode runtime: an inert PageRuntime that provides schema default state
 * without executing any side effects (lifecycle, watchers, datasources, events).
 *
 * Used by the edit canvas to render a structural preview of the page.
 */
import { useMemo } from 'react';
import dayjs from 'dayjs';
import type { PageSchema, ExpressionContext } from '@shenbi/schema';
import type { PageRuntime } from '../types/contracts';
import { createInitialState } from './state';

const EMPTY_OBJECT: Record<string, any> = Object.freeze({});
const RUNTIME_UTILS: Record<string, any> = Object.freeze({ dayjs });
const NOOP = () => {};
const NOOP_ASYNC = async () => {};

export function useDesignRuntime(page: PageSchema, hostParams?: Record<string, any>): PageRuntime {
  const state = useMemo(() => createInitialState(page), [page]);

  const params = useMemo(() => ({ ...page.params, ...hostParams }), [page.params, hostParams]);

  return useMemo(
    (): PageRuntime => ({
      state,
      dispatch: NOOP as PageRuntime['dispatch'],
      executeActions: NOOP_ASYNC as PageRuntime['executeActions'],
      getContext: (extra?: Partial<ExpressionContext>): ExpressionContext => ({
        state,
        params,
        computed: EMPTY_OBJECT,
        ds: EMPTY_OBJECT,
        utils: RUNTIME_UTILS,
        refs: EMPTY_OBJECT,
        ...extra,
      }),
      computed: EMPTY_OBJECT,
      dataSources: EMPTY_OBJECT,
      dialogPayloads: EMPTY_OBJECT,
      registerRef: NOOP,
    }),
    [state, params],
  );
}
