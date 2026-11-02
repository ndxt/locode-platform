import { i18n, useCurrentLocale } from '@shenbi/i18n';
import './i18n';
import React, { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { MonacoContent } from '@shenbi/monaco-tools';
import { ConfigProvider } from 'antd';
import type { CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import {
  buildPageMinimapModel,
  CanvasSurface,
  CanvasZoomHud,
  DEVICE_FRAME_PADDING,
  DEVICE_PRESETS,
  DevicePreviewBar,
  ResizableSplitPane,
  SelectionOverlay,
  type CanvasSurfaceHandle,
  useCanvasPan,
  useCanvasZoom,
} from '@shenbi/editor-ui/canvas-preview';
import { setupReactPageMonaco } from './react-page-monaco';
import { createReactPageTemplate } from './react-page-template';
import {
  registerReactPageSourceWriter,
  selectReactPageNode,
  updateReactPageFileState,
  useReactPageFileState,
} from './react-page-state';
import { instrumentReactPageSourceForPreview } from './react-page-jsx';
import {
  getReactPageRuntimeStatusClassName,
  getReactPageRuntimeStatusLabel,
  ReactPageRuntimeView,
  useReactPageRuntime,
} from './runtime';

function resolveSource(content: CanvasRendererRenderContext['content'], fileName?: string): string {
  return typeof content === 'string'
    ? content
    : createReactPageTemplate(fileName || 'React Page PoC');
}

interface ReactPageModuleTreeNode {
  id: string;
  name?: string | undefined;
  type: 'file' | 'directory';
  docType?: string | undefined;
  path: string;
  children?: ReactPageModuleTreeNode[] | undefined;
}

const MIN_PREVIEW_WIDTH = 200;
const MAX_PREVIEW_WIDTH = 3840;
const MIN_PREVIEW_HEIGHT = 200;
const MAX_PREVIEW_HEIGHT = 4320;
const DEFAULT_PREVIEW_DEVICE_ID = 'desktop';
const DEFAULT_REACT_PAGE_PREVIEW_HEIGHT = 1080;
const REACT_PAGE_MODULE_FILE_ID_PREFIX = 'react-page-module';
const REACT_PAGE_MODULE_ROOT_SUFFIX = '.modules';
const REACT_PAGE_IFRAME_THEME = { token: { motion: false } };
const REACT_PAGE_DEVICE_PRESETS = DEVICE_PRESETS.map((device) =>
  device.id === DEFAULT_PREVIEW_DEVICE_ID
    ? {
        ...device,
        get label() {
          return device.label;
        },
        width: 1920,
      }
    : device,
);

function clampNumber(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function flattenReactPageModuleTree(nodes: ReactPageModuleTreeNode[]): ReactPageModuleTreeNode[] {
  return nodes.flatMap((node) => [
    node,
    ...(node.children ? flattenReactPageModuleTree(node.children) : []),
  ]);
}

function normalizeReactPageEditorPath(path: string | undefined): string {
  const normalized = (path ?? '').replace(/\\/g, '/');
  return normalized.startsWith('/') ? normalized : `/${normalized}`;
}

function dirnameReactPageEditorPath(path: string | undefined): string {
  const normalized = normalizeReactPageEditorPath(path);
  const index = normalized.lastIndexOf('/');
  return index > 0 ? normalized.slice(0, index) : '';
}

function basenameReactPageEditorPath(path: string | undefined, fallback: string): string {
  const normalized = normalizeReactPageEditorPath(path);
  const value = normalized.split('/').filter(Boolean).pop();
  return value || fallback;
}

function reactPageModuleRootName(filePath: string | undefined, fallbackName: string): string {
  const baseName = basenameReactPageEditorPath(filePath, fallbackName).replace(/\.page\.tsx$/i, '');
  return `${baseName}${REACT_PAGE_MODULE_ROOT_SUFFIX}`;
}

function reactPageModuleRootDirId(pageId: string | undefined): string | undefined {
  return pageId ? `react-page-module-dir:${pageId}:root` : undefined;
}

function relativeReactPageModulePath(pageDir: string, modulePath: string): string | undefined {
  const normalizedModulePath = normalizeReactPageEditorPath(modulePath);
  if (pageDir && !normalizedModulePath.startsWith(`${pageDir}/`)) {
    return undefined;
  }
  const relativePath = pageDir
    ? normalizedModulePath.slice(pageDir.length + 1)
    : normalizedModulePath.replace(/^\/+/, '');
  return relativePath ? `./${relativePath}` : undefined;
}

function normalizeReactPageProjectModuleKey(value: string): string | undefined {
  const raw = value.replace(/\\/g, '/').trim();
  if (!raw) {
    return undefined;
  }
  const segments: string[] = [];
  for (const segment of raw.split('/')) {
    if (!segment || segment === '.') {
      continue;
    }
    if (segment === '..') {
      return undefined;
    }
    segments.push(segment);
  }
  return segments.length > 0 ? `./${segments.join('/')}` : undefined;
}

function decodeReactPageModuleIdSegment(value: string): string | undefined {
  try {
    return decodeURIComponent(value);
  } catch {
    return undefined;
  }
}

function reactPageModuleKeyFromFileId(
  pageId: string | undefined,
  fileId: string,
): string | undefined {
  if (!pageId) {
    return undefined;
  }
  const prefix = `${REACT_PAGE_MODULE_FILE_ID_PREFIX}:${pageId}:`;
  if (!fileId.startsWith(prefix)) {
    return undefined;
  }
  const decoded = decodeReactPageModuleIdSegment(fileId.slice(prefix.length));
  return decoded ? normalizeReactPageProjectModuleKey(decoded) : undefined;
}

function relativeOwnedReactPageModulePath(
  pageId: string | undefined,
  pagePath: string | undefined,
  pageName: string | undefined,
  moduleNode: ReactPageModuleTreeNode,
  sidecarRootPaths: Set<string>,
): string | undefined {
  const moduleKey = reactPageModuleKeyFromFileId(pageId, moduleNode.id);
  if (moduleKey) {
    return moduleKey;
  }
  const normalizedModulePath = normalizeReactPageEditorPath(moduleNode.path);
  for (const rootPath of sidecarRootPaths) {
    if (normalizedModulePath.startsWith(`${rootPath}/`)) {
      const relativePath = normalizedModulePath.slice(rootPath.length + 1);
      return relativePath ? `./${relativePath}` : undefined;
    }
  }
  const pageDir = dirnameReactPageEditorPath(pagePath);
  const sidecarRootPath = `${pageDir}/${reactPageModuleRootName(
    pagePath,
    `${pageName ?? 'react-page'}.page.tsx`,
  )}`;
  if (normalizedModulePath.startsWith(`${sidecarRootPath}/`)) {
    const relativePath = normalizedModulePath.slice(sidecarRootPath.length + 1);
    return relativePath ? `./${relativePath}` : undefined;
  }
  return relativeReactPageModulePath(pageDir, moduleNode.path);
}

function collectReactPageSidecarRootPaths(
  pageId: string | undefined,
  pagePath: string | undefined,
  pageName: string | undefined,
  nodes: ReactPageModuleTreeNode[],
): Set<string> {
  const rootPaths = new Set<string>();
  const expectedRootId = reactPageModuleRootDirId(pageId);
  const expectedRootName = reactPageModuleRootName(
    pagePath,
    `${pageName ?? 'react-page'}.page.tsx`,
  );
  for (const node of nodes) {
    if (node.type !== 'directory') {
      continue;
    }
    if (expectedRootId && node.id === expectedRootId) {
      rootPaths.add(normalizeReactPageEditorPath(node.path));
      continue;
    }
    if (node.name === expectedRootName) {
      rootPaths.add(normalizeReactPageEditorPath(node.path));
    }
  }
  return rootPaths;
}

export function resolveReactPageClickTarget(target: EventTarget | null): Element | null {
  if (!target) {
    return null;
  }
  const ownerDocument = (target as { ownerDocument?: Document | null }).ownerDocument ?? null;
  const elementCtor = ownerDocument?.defaultView?.Element ?? Element;
  return target instanceof elementCtor ? target : null;
}

interface ReactPageCanvasStageProps {
  source: string;
  runtimeState: ReturnType<typeof useReactPageRuntime>;
  surface: CanvasRendererRenderContext['surface'];
  selectedNodeId?: string | undefined;
  onSelectNode: (nodeId: string) => void;
  onDeselectNode: () => void;
  onRequestPropsInspector?: (() => void) | undefined;
  onOpenRuntimePage?: (() => void) | undefined;
}

export function ReactPagePreviewBoundary({
  renderMode,
  children,
}: {
  renderMode?: 'direct' | 'iframe' | undefined;
  children: React.ReactNode;
}) {
  return renderMode === 'iframe' ? (
    <ConfigProvider theme={REACT_PAGE_IFRAME_THEME}>{children}</ConfigProvider>
  ) : (
    children
  );
}

function ReactPageCanvasStage({
  source,
  runtimeState,
  surface,
  selectedNodeId,
  onSelectNode,
  onDeselectNode,
  onRequestPropsInspector,
  onOpenRuntimePage,
}: ReactPageCanvasStageProps) {
  const canvasScrollRef = useRef<HTMLElement | null>(null);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const [canvasSurface, setCanvasSurface] = useState<CanvasSurfaceHandle | null>(null);
  const [activeDeviceId, setActiveDeviceId] = useState(DEFAULT_PREVIEW_DEVICE_ID);
  const activeDevice =
    REACT_PAGE_DEVICE_PRESETS.find((device) => device.id === activeDeviceId) ??
    REACT_PAGE_DEVICE_PRESETS.find((device) => device.id === DEFAULT_PREVIEW_DEVICE_ID) ??
    REACT_PAGE_DEVICE_PRESETS[0]!;
  const [stageWidth, setStageWidth] = useState(activeDevice.width);
  const [stageHeight, setStageHeight] = useState(DEFAULT_REACT_PAGE_PREVIEW_HEIGHT);
  const [showDeviceFrame, setShowDeviceFrame] = useState(false);
  const effectiveDevice =
    activeDeviceId === 'custom'
      ? { ...activeDevice, id: 'custom', width: stageWidth }
      : activeDevice;
  const framePad =
    showDeviceFrame && effectiveDevice.frame ? DEVICE_FRAME_PADDING[effectiveDevice.frame] : null;
  const framePadH = framePad ? framePad[1] + framePad[3] : 0;
  const framePadV = framePad ? framePad[0] + framePad[2] : 0;

  const zoom = useCanvasZoom({
    canvasScrollRef,
    stageRef,
    canvasSurface,
    stageWidth,
    stageHeight,
    stageHeightMode: 'fixed',
  });
  const pan = useCanvasPan({
    canvasScrollRef,
    canvasSurface,
    activeCanvasTool: 'select',
    syncCanvasViewportState: zoom.syncCanvasViewportState,
    closeZoomMenu: () => zoom.setZoomMenuState({ open: false }),
  });
  const {
    canvasScale,
    canvasViewportState,
    canvasWorkspaceWidth,
    canvasWorkspaceHeight,
    canvasStageLeft,
    canvasStageTop,
    zoomMenuState,
    zoomMenuRef,
    canvasChromeRef,
    updateCanvasScalePreset,
    fitCanvasToViewport,
  } = zoom;
  const { isCanvasPanning, isSpacePressed } = pan;
  const minimapModel = useMemo(
    () =>
      buildPageMinimapModel({
        viewportState: canvasViewportState,
        canvasScale,
        stageWidth,
        stageHeight,
        stageLeft: canvasStageLeft,
        stageTop: canvasStageTop,
      }),
    [canvasScale, canvasStageLeft, canvasStageTop, canvasViewportState, stageHeight, stageWidth],
  );

  useEffect(() => {
    if (!canvasSurface) {
      return;
    }
    let cancelled = false;
    const runFit = () => {
      if (!cancelled) {
        fitCanvasToViewport();
      }
    };
    const rafId = window.requestAnimationFrame(() => {
      window.requestAnimationFrame(runFit);
    });
    const timerId = window.setTimeout(runFit, 150);
    return () => {
      cancelled = true;
      window.cancelAnimationFrame(rafId);
      window.clearTimeout(timerId);
    };
  }, [canvasSurface, fitCanvasToViewport, source]);

  useEffect(() => {
    const rootElement = canvasSurface?.rootElement;
    if (!rootElement) {
      return;
    }
    const handleClick = (event: MouseEvent) => {
      if (isCanvasPanning || isSpacePressed) {
        return;
      }
      const target = resolveReactPageClickTarget(event.target);
      if (!target) {
        onDeselectNode();
        return;
      }
      const hit = target.closest('[data-shenbi-node-id]');
      if (!hit || !rootElement.contains(hit)) {
        onDeselectNode();
        return;
      }
      const nodeId = hit.getAttribute('data-shenbi-node-id');
      if (!nodeId) {
        onDeselectNode();
        return;
      }
      event.preventDefault();
      event.stopPropagation();
      onSelectNode(nodeId);
      onRequestPropsInspector?.();
    };
    rootElement.addEventListener('click', handleClick, true);
    return () => {
      rootElement.removeEventListener('click', handleClick, true);
    };
  }, [
    canvasSurface,
    isCanvasPanning,
    isSpacePressed,
    onDeselectNode,
    onRequestPropsInspector,
    onSelectNode,
  ]);

  const handleSelectDevice = useCallback((id: string) => {
    const nextDevice = REACT_PAGE_DEVICE_PRESETS.find((device) => device.id === id);
    if (!nextDevice) {
      return;
    }
    setActiveDeviceId(id);
    setStageWidth(nextDevice.width);
  }, []);

  const handleChangeViewportWidth = useCallback((width: number) => {
    setActiveDeviceId('custom');
    setStageWidth(clampNumber(Math.round(width), MIN_PREVIEW_WIDTH, MAX_PREVIEW_WIDTH));
  }, []);

  const handleChangeViewportHeight = useCallback((height: number) => {
    setStageHeight(clampNumber(Math.round(height), MIN_PREVIEW_HEIGHT, MAX_PREVIEW_HEIGHT));
  }, []);

  const canvasCursorClassName = isCanvasPanning
    ? 'cursor-grabbing'
    : isSpacePressed
      ? 'cursor-grab'
      : '';
  const runtimePreview = (
    <ReactPageRuntimeView
      source={source}
      runtimeState={runtimeState}
      className="h-full min-h-full"
    />
  );
  const previewContent = (
    <ReactPagePreviewBoundary renderMode={surface.renderMode}>
      {runtimePreview}
    </ReactPagePreviewBoundary>
  );

  return (
    <section className="relative flex min-h-0 min-w-0 flex-1 flex-col bg-bg-canvas">
      <div ref={canvasChromeRef} className="canvas-toolbar-layer">
        <CanvasZoomHud
          onMinimapViewportChange={({ x, y }) => {
            const element = canvasScrollRef.current;
            if (!element) return;
            element.scrollLeft = x * canvasScale + canvasStageLeft;
            element.scrollTop = y * canvasScale + canvasStageTop;
            zoom.syncCanvasViewportState();
          }}
          scale={canvasScale}
          minimapModel={minimapModel}
          menuOpen={zoomMenuState.open}
          menuRef={zoomMenuRef}
          onZoomOut={() => zoom.zoomCanvasOut()}
          onZoomIn={() => zoom.zoomCanvasIn()}
          onToggleMenu={() => zoom.setZoomMenuState((current) => ({ open: !current.open }))}
          onSelectScale={updateCanvasScalePreset}
          onFit={() => {
            fitCanvasToViewport();
            zoom.setZoomMenuState({ open: false });
          }}
        />
      </div>
      <main
        data-shenbi-shortcut-area="canvas"
        ref={(node) => {
          canvasScrollRef.current = node;
        }}
        className={`relative flex-1 overflow-auto scrollbar-hide canvas-grid ${canvasCursorClassName}`}
        onPointerDown={pan.handleCanvasPointerDown}
        onPointerMove={pan.handleCanvasPointerMove}
        onPointerUp={pan.handleCanvasPointerUp}
        onPointerCancel={pan.handleCanvasPointerUp}
      >
        <div
          className="relative"
          style={{
            width: `${canvasWorkspaceWidth}px`,
            height: `${canvasWorkspaceHeight}px`,
            minWidth: `${canvasWorkspaceWidth}px`,
            minHeight: `${canvasWorkspaceHeight}px`,
          }}
        >
          <div
            ref={stageRef}
            className="absolute"
            style={{
              left: `${canvasStageLeft}px`,
              top: `${canvasStageTop}px`,
              width: `${stageWidth + framePadH}px`,
              minHeight: `${stageHeight + framePadV}px`,
              transform: `translate3d(0, 0, 0) scale(${canvasScale})`,
              transformOrigin: 'top left',
              willChange: 'transform',
              backfaceVisibility: 'hidden',
            }}
          >
            {framePad ? (
              <div className={`device-frame device-frame--${effectiveDevice.frame}`}>
                <div
                  className="relative z-10 stage-viewport overflow-hidden rounded-sm border border-border-ide"
                  style={{
                    width: `${stageWidth}px`,
                    minHeight: `${stageHeight}px`,
                    height: `${stageHeight}px`,
                  }}
                >
                  <CanvasSurface
                    mode={surface.renderMode ?? 'direct'}
                    themeClassName={`theme-${surface.theme ?? 'light'}`}
                    heightMode="fixed"
                    minHeight={stageHeight}
                    onReady={setCanvasSurface}
                  >
                    {previewContent}
                  </CanvasSurface>
                </div>
              </div>
            ) : (
              <div
                className="relative z-10 stage-viewport overflow-hidden rounded-sm border border-border-ide"
                style={{
                  width: `${stageWidth}px`,
                  minHeight: `${stageHeight}px`,
                  height: `${stageHeight}px`,
                }}
              >
                <CanvasSurface
                  mode={surface.renderMode ?? 'direct'}
                  themeClassName={`theme-${surface.theme ?? 'light'}`}
                  heightMode="fixed"
                  minHeight={stageHeight}
                  onReady={setCanvasSurface}
                >
                  {previewContent}
                </CanvasSurface>
              </div>
            )}
          </div>

          <div
            className="absolute flex items-center justify-center"
            style={{
              left: `${canvasStageLeft}px`,
              top: `${canvasStageTop - 48}px`,
              width: `${(stageWidth + framePadH) * canvasScale}px`,
              pointerEvents: 'none',
              zIndex: 20,
            }}
          >
            <DevicePreviewBar
              presets={REACT_PAGE_DEVICE_PRESETS}
              activeDeviceId={activeDeviceId}
              stageWidth={stageWidth}
              viewportMode="fixed"
              widthMode="fixed"
              widthLabel={String(stageWidth)}
              heightLabel={String(stageHeight)}
              scale={canvasViewportState.scale}
              showDeviceFrame={showDeviceFrame}
              hasFrame={Boolean(effectiveDevice.frame)}
              onSelectDevice={handleSelectDevice}
              onChangeWidth={handleChangeViewportWidth}
              onChangeHeight={handleChangeViewportHeight}
              onToggleFrame={() => setShowDeviceFrame((value) => !value)}
              onSelectScale={updateCanvasScalePreset}
              onFit={fitCanvasToViewport}
              onOpenRuntimePage={onOpenRuntimePage}
            />
          </div>

          <div
            className="absolute"
            style={{
              left: `${canvasStageLeft + (framePad ? framePad[3] * canvasScale : 0)}px`,
              top: `${canvasStageTop + (framePad ? framePad[0] * canvasScale : 0)}px`,
              width: `${stageWidth * canvasScale}px`,
              height: `${stageHeight * canvasScale}px`,
              pointerEvents: 'none',
              zIndex: 20,
            }}
          >
            <SelectionOverlay
              surface={canvasSurface}
              selectedNodeSchemaId={selectedNodeId}
              hoverEnabled={!isCanvasPanning && !isSpacePressed}
              canvasScale={canvasScale}
            />
          </div>
        </div>
      </main>
    </section>
  );
}

export function ReactPageEditor({
  file,
  content,
  filesystem,
  surface,
  document,
  canvasHost,
}: CanvasRendererRenderContext) {
  useCurrentLocale();
  const fileKey = file.id ?? file.path ?? file.name ?? 'react-page';
  const monacoModelUri = useMemo(
    () => `file:///locode/react-pages/${encodeURIComponent(fileKey)}.page.tsx`,
    [fileKey],
  );
  const externalSource = useMemo(() => resolveSource(content, file.name), [content, file.name]);
  const [source, setSource] = useState(externalSource);
  const sourceRef = useRef(source);
  const [projectModules, setProjectModules] = useState<Record<string, string>>({});
  const projectModulesRef = useRef(projectModules);
  projectModulesRef.current = projectModules;
  const moduleFileKeyRef = useRef(fileKey);
  const [moduleErrors, setModuleErrors] = useState<string[]>([]);
  const [moduleReload, setModuleReload] = useState(0);
  const previousFileKeyRef = useRef(fileKey);
  const lastExternalSourceRef = useRef(externalSource);
  const previewSource = useMemo(() => instrumentReactPageSourceForPreview(source).source, [source]);
  const runtimeState = useReactPageRuntime(previewSource, {
    fileName: file.name ?? 'react-page.page.tsx',
    entryFileName: basenameReactPageEditorPath(file.path, `${file.name ?? 'react-page'}.page.tsx`),
    modules: projectModules,
    ...(file.id ? { pageId: file.id } : {}),
  });
  const reactPageState = useReactPageFileState(fileKey);
  const onHostSurfaceReady = canvasHost.overlay.onSurfaceReady;
  const compileStatusLabel = getReactPageRuntimeStatusLabel(runtimeState);
  const compileStatusClass = getReactPageRuntimeStatusClassName(runtimeState);

  useLayoutEffect(() => {
    setupReactPageMonaco();
  }, []);

  useEffect(() => {
    if (previousFileKeyRef.current !== fileKey) {
      previousFileKeyRef.current = fileKey;
      lastExternalSourceRef.current = externalSource;
      sourceRef.current = externalSource;
      setSource(externalSource);
      return;
    }
    if (lastExternalSourceRef.current !== externalSource) {
      lastExternalSourceRef.current = externalSource;
      sourceRef.current = externalSource;
      setSource(externalSource);
    }
  }, [externalSource, fileKey]);

  useEffect(() => {
    let cancelled = false;
    if (moduleFileKeyRef.current !== fileKey) {
      moduleFileKeyRef.current = fileKey;
      projectModulesRef.current = {};
      setProjectModules({});
    }
    setModuleErrors([]);
    const loadModules = async () => {
      if (!filesystem?.listTree || !filesystem.readFile) {
        setProjectModules({});
        return;
      }
      const tree = await filesystem.listTree();
      const files = flattenReactPageModuleTree(tree as ReactPageModuleTreeNode[]);
      const sidecarRootPaths = collectReactPageSidecarRootPaths(
        file.id,
        file.path,
        file.name,
        files,
      );
      const nextModules: Record<string, string> = {};
      const errors: string[] = [];
      for (const node of files) {
        if (node.type !== 'file' || node.docType !== 'react-page-module') {
          continue;
        }
        const modulePath = relativeOwnedReactPageModulePath(
          file.id,
          file.path,
          file.name,
          node,
          sidecarRootPaths,
        );
        if (!modulePath) {
          continue;
        }
        try {
          const content = await filesystem.readFile(node.id);
          if (cancelled) return;
          if (typeof content === 'string') nextModules[modulePath] = content;
        } catch (cause) {
          if (cancelled) return;
          errors.push(`${modulePath}: ${cause instanceof Error ? cause.message : String(cause)}`);
          const previous = projectModulesRef.current[modulePath];
          if (previous !== undefined) nextModules[modulePath] = previous;
        }
      }
      if (!cancelled) {
        setProjectModules(nextModules);
        setModuleErrors(errors);
      }
    };
    void loadModules().catch((cause) => {
      if (!cancelled) {
        setModuleErrors([cause instanceof Error ? cause.message : String(cause)]);
      }
    });
    return () => {
      cancelled = true;
    };
  }, [file.id, file.path, file.name, fileKey, filesystem, moduleReload]);

  useEffect(() => {
    document?.reportUndoRedoState({ canUndo: false, canRedo: false });
  }, [document]);

  useEffect(() => {
    onHostSurfaceReady?.(null);
    return () => {
      onHostSurfaceReady?.(null);
    };
  }, [onHostSurfaceReady]);

  useEffect(() => {
    const compiled = runtimeState.compiled;
    updateReactPageFileState({
      fileId: fileKey,
      fileName: file.name,
      source,
      compile: {
        ok: compiled.ok,
        ...(!compiled.ok ? { error: compiled.error } : {}),
        diagnostics: compiled.diagnostics,
      },
    });
  }, [file.name, fileKey, runtimeState.compiled, source]);

  useEffect(() => {
    return registerReactPageSourceWriter(fileKey, (nextSource, options) => {
      if (nextSource === sourceRef.current) return;
      sourceRef.current = nextSource;
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      if (options?.markDirty ?? true) {
        document?.markDirty(true);
      }
    });
  }, [document, fileKey]);

  const handleChange = useCallback(
    (nextSource: string) => {
      if (nextSource === sourceRef.current) return;
      sourceRef.current = nextSource;
      setSource(nextSource);
      document?.replaceDocument?.(nextSource);
      document?.markDirty(true);
    },
    [document],
  );

  const handleOpenRuntimePage = useCallback(() => {
    canvasHost.interaction.onOpenRuntimePage?.();
  }, [canvasHost.interaction]);

  const handleSelectPreviewNode = useCallback(
    (nodeId: string) => {
      selectReactPageNode(fileKey, nodeId);
    },
    [fileKey],
  );

  const handleDeselectPreviewNode = useCallback(() => {
    selectReactPageNode(fileKey, undefined);
  }, [fileKey]);

  const handleRequestPropsInspector = useCallback(() => {
    canvasHost.interaction.requestInspectorTab?.('react-page.props');
  }, [canvasHost.interaction]);

  return (
    <ResizableSplitPane
      className="h-full bg-bg-editor text-text-primary"
      defaultLeftWidth={520}
      minLeftWidth={420}
      minRightWidth={620}
      resizerLabel={i18n.t('resize', { ns: 'pluginReactPage' })}
    >
      <section className="flex min-h-0 min-w-0 flex-col border-r border-border-ide">
        <div className="flex h-9 shrink-0 items-center justify-between border-b border-border-ide bg-bg-panel px-3">
          <span className="text-xs font-medium text-text-primary">{file.name ?? 'React Page'}</span>
          <span
            className={`text-[11px] ${compileStatusClass}`}
            data-testid="react-page-compile-status"
          >
            {compileStatusLabel}
          </span>
        </div>
        {moduleErrors.length > 0 ? (
          <div role="alert" className="border-b border-border-ide p-3 text-xs">
            <p>{i18n.t('module.readFailed', { ns: 'pluginReactPage' })}</p>
            {moduleErrors.map((error) => (
              <p key={error} className="break-words">
                {error}
              </p>
            ))}
            <button type="button" onClick={() => setModuleReload((value) => value + 1)}>
              {i18n.t('module.retryRead', { ns: 'pluginReactPage' })}
            </button>
          </div>
        ) : null}
        <div className="min-h-0 flex-1">
          <MonacoContent
            key={monacoModelUri}
            value={source}
            language="typescript"
            modelUri={monacoModelUri}
            height="100%"
            fontSize={13}
            wordWrap="off"
            readOnly={surface.readOnly}
            onChange={handleChange}
          />
        </div>
      </section>

      <ReactPageCanvasStage
        source={previewSource}
        runtimeState={runtimeState}
        surface={surface}
        selectedNodeId={reactPageState.selectedNodeId}
        onSelectNode={handleSelectPreviewNode}
        onDeselectNode={handleDeselectPreviewNode}
        onRequestPropsInspector={handleRequestPropsInspector}
        onOpenRuntimePage={
          canvasHost.interaction.onOpenRuntimePage ? handleOpenRuntimePage : undefined
        }
      />
    </ResizableSplitPane>
  );
}
