import { lazy, Suspense, useLayoutEffect, useMemo, useRef, type ComponentProps } from 'react';
import { useWorkspacePage } from './ApplicationWorkspace';
import { useLocation, useNavigate } from 'react-router-dom';
import { createApplicationRuntimeRouterAdapter, readRuntimePageQuery } from '../runtime-router';
import { decodePageParameterValues, type PageSchema } from '@shenbi/schema';
import { RuntimeNavigationCancelled } from '@shenbi/engine';
import { WorkspaceReactOverlayProvider, useWorkspaceReactLibrary } from './WorkspaceReactOverlays';
const ReactPageRuntimeView = lazy(() =>
  import('@shenbi/editor-plugin-react-page/runtime').then((module) => ({
    default: module.ReactPageRuntimeView,
  })),
);

type WorkspaceReactPageProps = ComponentProps<typeof ReactPageRuntimeView> & {
  paramsSchema?: PageSchema['paramsSchema'] | undefined;
  paramsDefaults?: PageSchema['params'] | undefined;
};
export function WorkspaceReactPage(props: WorkspaceReactPageProps) {
  return (
    <WorkspaceReactOverlayProvider>
      <WorkspaceReactPageContent {...props} />
    </WorkspaceReactOverlayProvider>
  );
}
function WorkspaceReactPageContent({
  paramsSchema,
  paramsDefaults,
  ...props
}: WorkspaceReactPageProps) {
  const page = useWorkspacePage();
  const componentLibrary = useWorkspaceReactLibrary();
  const location = useLocation();
  const browserNavigate = useNavigate();
  const router = useMemo(
    () =>
      page?.router ??
      createApplicationRuntimeRouterAdapter({
        location,
        navigate: browserNavigate,
        applicationId: props.appId,
      }),
    [page?.router, location, browserNavigate, props.appId],
  );
  const owner = useRef({});
  const lifetime = useMemo(
    () => ({ alive: true, cleanups: new Set<() => void>() }),
    [page?.adapter],
  );
  const isCurrent = () => lifetime.alive && page?.adapter.isCurrent?.() !== false;
  const workspace = useMemo(
    () =>
      page
        ? {
            instanceId: page.adapter.instanceId,
            onRefresh: (handler: () => void | Promise<void>) => {
              if (!isCurrent()) return () => {};
              const unregister = page.adapter.registerRefresh(() => {
                if (isCurrent()) return handler();
              });
              const cleanup = () => {
                unregister();
                lifetime.cleanups.delete(cleanup);
              };
              lifetime.cleanups.add(cleanup);
              return cleanup;
            },
            refreshTabs: (target?: Parameters<typeof page.adapter.refreshTabs>[0]) =>
              isCurrent()
                ? page.adapter.refreshTabs(target)
                : Promise.resolve({ accepted: 0, unsupported: 0, missing: true }),
            setTitle: (title?: string) => {
              if (isCurrent()) page.adapter.setTitle(title);
            },
            setDirty: (dirty: boolean) => {
              if (isCurrent()) page.adapter.setDirty(owner.current, dirty);
            },
          }
        : undefined,
    [page?.adapter, lifetime],
  );
  const navigate = useMemo(
    () => (to: unknown, options?: { replace?: boolean }) => {
      if (!isCurrent()) return Promise.reject(new RuntimeNavigationCancelled());
      return options?.replace ? router.replace?.(to) : router.push?.(to);
    },
    [router, lifetime],
  );
  useLayoutEffect(() => {
    lifetime.alive = true;
    return () => {
      lifetime.alive = false;
      lifetime.cleanups.forEach((cleanup) => cleanup());
      page?.adapter.setDirty(owner.current, false);
    };
  }, [page?.adapter, lifetime]);
  const params = useMemo(
    () =>
      page
        ? {
            ...paramsDefaults,
            ...decodePageParameterValues(paramsSchema, readRuntimePageQuery(page.location.search)),
          }
        : props.params,
    [page?.location.search, paramsSchema, paramsDefaults, props.params],
  );
  return (
    <Suspense fallback={null}>
      <ReactPageRuntimeView
        {...props}
        params={params}
        workspace={workspace}
        navigate={navigate}
        componentLibrary={componentLibrary}
      />
    </Suspense>
  );
}
