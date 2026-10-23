import * as antd from 'antd';
import { useMemo, useRef, type ComponentProps, type ReactNode } from 'react';
import { useWorkspacePage } from './ApplicationWorkspace';

export function WorkspaceReactOverlayProvider({ children }: { children: ReactNode }) {
  const page = useWorkspacePage();
  if (!page) return children;
  const getContainer = () => page.popupContainer ?? document.body;
  return (
    <antd.ConfigProvider getPopupContainer={getContainer}>
      <antd.App
        style={{ height: '100%' }}
        message={{ getContainer }}
        notification={{ getContainer }}
      >
        {children}
      </antd.App>
    </antd.ConfigProvider>
  );
}

export function useWorkspaceReactLibrary(): typeof antd | undefined {
  const page = useWorkspacePage();
  const latest = useRef(page);
  latest.current = page;
  const scope = antd.App.useApp();
  const scopeRef = useRef(scope);
  scopeRef.current = scope;
  return useMemo(() => {
    if (!page) return undefined;
    function Modal(props: ComponentProps<typeof antd.Modal>) {
      const current = useWorkspacePage();
      const opened = useRef(false);
      const active = current?.active !== false;
      if (active && props.open) opened.current = true;
      return (
        <antd.Modal
          {...props}
          getContainer={
            props.getContainer ?? (() => latest.current?.popupContainer ?? document.body)
          }
          {...(!active
            ? {
                open: false,
                forceRender: opened.current || props.forceRender,
                destroyOnHidden: false,
              }
            : {})}
        />
      );
    }
    function Drawer(props: ComponentProps<typeof antd.Drawer>) {
      const current = useWorkspacePage();
      const opened = useRef(false);
      const active = current?.active !== false;
      if (active && props.open) opened.current = true;
      return (
        <antd.Drawer
          {...props}
          getContainer={
            props.getContainer ?? (() => latest.current?.popupContainer ?? document.body)
          }
          {...(!active
            ? {
                open: false,
                forceRender: opened.current || props.forceRender,
                destroyOnHidden: false,
              }
            : {})}
        />
      );
    }
    const modal = Object.assign(Modal, antd.Modal);
    for (const method of ['confirm', 'info', 'success', 'warning', 'error'] as const) {
      modal[method] = (config) =>
        (scopeRef.current.modal?.[method] ?? antd.Modal[method])({
          ...config,
          getContainer:
            config.getContainer ?? (() => latest.current?.popupContainer ?? document.body),
        });
    }
    return {
      ...antd,
      Modal: modal,
      Drawer: Object.assign(Drawer, antd.Drawer),
      message: { ...antd.message, ...scopeRef.current.message },
      notification: { ...antd.notification, ...scopeRef.current.notification },
    } as typeof antd;
  }, [page?.adapter]);
}
