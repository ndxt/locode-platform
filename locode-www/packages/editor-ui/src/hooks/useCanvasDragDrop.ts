import React from 'react';
import type { CanvasSurfaceHandle, CanvasToolMode, CanvasDropTarget } from '../canvas/types';
import { resolveNodeDropIndicator, type CanvasDropIndicator } from '../canvas/drop-indicator';
import { STAGE_MIN_HEIGHT } from '../canvas/constants';
import { readPaletteDragPayload } from '../panels/PalettePanel';

interface CanvasDragSession {
  source: 'component' | 'selected-node';
  componentType?: string;
}

export interface CanvasDragPreview {
  label: string;
  clientX: number;
  clientY: number;
}

export interface CanvasDropCandidate {
  id: string;
  indicator: CanvasDropIndicator;
  label: string;
}

type PointerCoordinateSpace = 'host' | 'surface';

interface SelectedNodePointerDragSession {
  pointerId: number;
  sourceWindow: Window;
  coordinateSpace: PointerCoordinateSpace;
  startClientX: number;
  startClientY: number;
  lastClientX: number;
  lastClientY: number;
  active: boolean;
  cleanup: () => void;
}

interface SelectedPointerStartEvent {
  button?: number;
  pointerId: number;
  clientX: number;
  clientY: number;
  currentTarget: EventTarget | null;
  target: EventTarget | null;
  preventDefault: () => void;
  stopPropagation?: () => void;
}

const SELECTED_NODE_DRAG_MOVE_TOLERANCE = 5;
const SELECTED_NODE_DRAG_INTERACTIVE_SELECTOR = [
  'input',
  'textarea',
  'button',
  'select',
  'a[href]',
  '[contenteditable="true"]',
  '[role="button"]',
  '[role="combobox"]',
  '.ant-select',
  '.ant-picker',
  '.ant-cascader-picker',
  '.ant-input',
  '.ant-input-number',
  '.ant-mentions',
].join(',');
const CANVAS_DROP_CANDIDATE_SELECTOR = '.canvas-drag-target-options';

function isElementTarget(target: EventTarget | null): target is Element {
  return (
    Boolean(target) &&
    typeof (target as Node).nodeType === 'number' &&
    (target as Node).nodeType === 1 &&
    typeof (target as Element).closest === 'function'
  );
}

function isPrimaryPointerButton(event: { button?: number }): boolean {
  return event.button === 0 || event.button === undefined;
}

function hasPointerMovedBeyondThreshold(
  clientX: number,
  clientY: number,
  startClientX: number,
  startClientY: number,
): boolean {
  return (
    Math.abs(clientX - startClientX) > SELECTED_NODE_DRAG_MOVE_TOLERANCE ||
    Math.abs(clientY - startClientY) > SELECTED_NODE_DRAG_MOVE_TOLERANCE
  );
}

function isInteractiveDragTarget(target: EventTarget | null, dragRoot: Element | null): boolean {
  if (!isElementTarget(target)) {
    return false;
  }
  const interactiveTarget = target.closest(SELECTED_NODE_DRAG_INTERACTIVE_SELECTOR);
  if (!interactiveTarget) {
    return false;
  }
  return interactiveTarget !== dragRoot;
}

function isDropCandidateControlTarget(target: EventTarget | null): boolean {
  return isElementTarget(target) && Boolean(target.closest(CANVAS_DROP_CANDIDATE_SELECTOR));
}

function isRootLevelTreeId(treeId: string | undefined): boolean {
  return Boolean(treeId && (treeId === 'body' || /^body\.\d+$/.test(treeId)));
}

export interface UseCanvasDragDropOptions {
  /** The stage element ref */
  stageRef: React.RefObject<HTMLDivElement | null>;
  /** Canvas surface handle */
  canvasSurface: CanvasSurfaceHandle | null;
  /** Current canvas scale */
  canvasScale: number;
  /** Current stage width */
  stageWidth: number;
  /** Ref to current stage content height */
  stageContentHeightRef: React.RefObject<number>;
  /** Active canvas tool mode */
  activeCanvasTool: CanvasToolMode;
  /** Whether canvas is read-only */
  canvasReadOnly: boolean;
  /** ID of the currently selected node's schema ID */
  selectedNodeSchemaId?: string | undefined;
  /** ID of the currently selected node in the tree */
  selectedNodeTreeId?: string | undefined;
  /** Check if a drop target can accept inside drops */
  canCanvasDropInsideNode?: ((nodeSchemaId: string) => boolean) | undefined;
  /** Callback when a component is inserted via drag-drop */
  onCanvasInsertComponent?: ((componentType: string, target: CanvasDropTarget) => void) | undefined;
  /** Callback when the selected node is moved via drag-drop */
  onCanvasMoveSelectedNode?: ((target: CanvasDropTarget) => void) | undefined;
}

export interface UseCanvasDragDropReturn {
  canvasDragSession: CanvasDragSession | null;
  canvasDropIndicator: CanvasDropIndicator | null;
  canvasDropCandidates: CanvasDropCandidate[];
  activeDropCandidateId: string | null;
  canvasDragPreview: CanvasDragPreview | null;
  isSelectedNodeDragging: boolean;
  clearCanvasDragState: () => void;
  handleCanvasDragOver: (event: React.DragEvent<HTMLElement>) => void;
  handleCanvasDragLeave: (event: React.DragEvent<HTMLElement>) => void;
  handleCanvasDrop: (event: React.DragEvent<HTMLElement>) => void;
  handleSidebarStartDragComponent: (componentType: string) => void;
  handleSidebarEndDragComponent: () => void;
  handleSelectedDragStart: (event: React.DragEvent<HTMLDivElement>) => void;
  handleSelectedPointerDown: (event: React.PointerEvent<HTMLElement>) => void;
  handleCanvasDropCandidateHover: (candidateId: string | null) => void;
}

export function useCanvasDragDrop({
  stageRef,
  canvasSurface,
  canvasScale,
  stageWidth,
  stageContentHeightRef,
  activeCanvasTool,
  canvasReadOnly,
  selectedNodeSchemaId,
  selectedNodeTreeId,
  canCanvasDropInsideNode,
  onCanvasInsertComponent,
  onCanvasMoveSelectedNode,
}: UseCanvasDragDropOptions): UseCanvasDragDropReturn {
  const [canvasDragSession, setCanvasDragSession] = React.useState<CanvasDragSession | null>(null);
  const [canvasDropIndicator, setCanvasDropIndicator] = React.useState<CanvasDropIndicator | null>(
    null,
  );
  const [canvasDropCandidates, setCanvasDropCandidates] = React.useState<CanvasDropCandidate[]>([]);
  const [activeDropCandidateId, setActiveDropCandidateId] = React.useState<string | null>(null);
  const [canvasDragPreview, setCanvasDragPreview] = React.useState<CanvasDragPreview | null>(null);
  const pointerDragSessionRef = React.useRef<SelectedNodePointerDragSession | null>(null);
  const canvasDropIndicatorRef = React.useRef<CanvasDropIndicator | null>(null);
  const canvasDropCandidatesRef = React.useRef<CanvasDropCandidate[]>([]);
  const activeDropCandidateIdRef = React.useRef<string | null>(null);
  const activeCanvasDragSessionRef = React.useRef<CanvasDragSession | null>(null);

  const isSelectedNodeDragging =
    canvasDragSession?.source === 'selected-node' && Boolean(canvasDragPreview);

  const getHostClientPoint = React.useCallback(
    (clientX: number, clientY: number, coordinateSpace: PointerCoordinateSpace) => {
      if (coordinateSpace === 'surface' && canvasSurface?.mode === 'iframe') {
        const frameRect = canvasSurface.hostElement?.getBoundingClientRect();
        if (frameRect) {
          return {
            clientX: clientX + frameRect.left,
            clientY: clientY + frameRect.top,
          };
        }
      }
      return { clientX, clientY };
    },
    [canvasSurface],
  );

  const getCoordinateSpace = React.useCallback(
    (target: EventTarget | null): PointerCoordinateSpace => {
      const ownerDocument = (target as { ownerDocument?: Document } | null)?.ownerDocument;
      if (
        canvasSurface?.mode === 'iframe' &&
        ownerDocument &&
        ownerDocument === canvasSurface.ownerDocument
      ) {
        return 'surface';
      }
      return 'host';
    },
    [canvasSurface],
  );

  const resolvePaletteComponentType = React.useCallback(
    (dataTransfer: DataTransfer | null): string | null => {
      const payload = readPaletteDragPayload(dataTransfer);
      if (!payload || payload.kind !== 'component') {
        return null;
      }
      return payload.type;
    },
    [],
  );

  const clearCanvasDragState = React.useCallback(() => {
    pointerDragSessionRef.current?.cleanup();
    pointerDragSessionRef.current = null;
    activeCanvasDragSessionRef.current = null;
    setCanvasDragSession(null);
    setCanvasDropIndicator(null);
    canvasDropIndicatorRef.current = null;
    setCanvasDropCandidates([]);
    canvasDropCandidatesRef.current = [];
    setActiveDropCandidateId(null);
    activeDropCandidateIdRef.current = null;
    setCanvasDragPreview(null);
  }, []);

  // Clear drag state when switching to pan tool
  React.useEffect(() => {
    if (activeCanvasTool === 'pan') {
      clearCanvasDragState();
    }
  }, [activeCanvasTool, clearCanvasDragState]);

  const resolveRootDropCandidate = React.useCallback((): CanvasDropCandidate => {
    const indicator: CanvasDropIndicator = {
      target: { placement: 'root' },
      top: 0,
      left: 0,
      width: stageWidth,
      height: Math.max(stageContentHeightRef.current, STAGE_MIN_HEIGHT),
      variant: 'frame',
      label: '放到页面根节点',
      candidateLabel: '页面根',
      targetLabel: '页面根节点',
    };
    return {
      id: 'root',
      indicator,
      label: indicator.candidateLabel ?? indicator.label ?? '页面根',
    };
  }, [stageContentHeightRef, stageWidth]);

  const resolveCanvasDropCandidates = React.useCallback(
    (clientX: number, clientY: number): CanvasDropCandidate[] => {
      const stageElement = stageRef.current;
      const surface = canvasSurface;
      if (!stageElement || !surface) {
        return [];
      }

      const stageRect = stageElement.getBoundingClientRect();
      if (
        clientX < stageRect.left ||
        clientX > stageRect.right ||
        clientY < stageRect.top ||
        clientY > stageRect.bottom
      ) {
        return [];
      }

      const localX = (clientX - stageRect.left) / canvasScale;
      const localY = (clientY - stageRect.top) / canvasScale;
      const nodeElements = [
        ...(surface.rootElement?.querySelectorAll('[data-shenbi-node-id]') ?? []),
      ];
      const selectedElement = selectedNodeSchemaId
        ? surface.findNodeElement(selectedNodeSchemaId)
        : null;
      const isMovingSelectedNode =
        pointerDragSessionRef.current?.active ||
        activeCanvasDragSessionRef.current?.source === 'selected-node';

      const candidates = nodeElements
        .filter((element) => {
          if (!isMovingSelectedNode || !selectedElement) {
            return true;
          }
          return element !== selectedElement && !selectedElement.contains(element);
        })
        .map((element) => {
          const rect = surface.getRelativeRect(element);
          const contains =
            localX >= rect.left &&
            localX <= rect.left + rect.width &&
            localY >= rect.top &&
            localY <= rect.top + rect.height;
          return { element, rect, area: rect.width * rect.height, contains };
        })
        .filter((item) => item.contains && item.rect.width > 0 && item.rect.height > 0)
        .sort((left, right) => left.area - right.area);

      const resolvedCandidates: CanvasDropCandidate[] = [];
      const seenCandidateIds = new Set<string>();

      for (const hit of candidates) {
        const nodeId = hit.element.getAttribute('data-shenbi-node-id') ?? undefined;
        if (!nodeId) {
          continue;
        }
        const targetLabel = hit.element.getAttribute('data-shenbi-component-type') ?? nodeId;
        const indicator = resolveNodeDropIndicator(
          nodeId,
          hit.rect,
          localY,
          canCanvasDropInsideNode?.(nodeId) ?? true,
          targetLabel,
        );
        const candidateId = `${indicator.target.placement}:${nodeId}`;
        if (seenCandidateIds.has(candidateId)) {
          continue;
        }
        seenCandidateIds.add(candidateId);
        resolvedCandidates.push({
          id: candidateId,
          indicator,
          label: indicator.candidateLabel ?? indicator.label ?? targetLabel,
        });
      }

      const rootCandidate = resolveRootDropCandidate();
      const canUseRootCandidate = !isMovingSelectedNode || !isRootLevelTreeId(selectedNodeTreeId);
      if (canUseRootCandidate && !seenCandidateIds.has(rootCandidate.id)) {
        resolvedCandidates.push(rootCandidate);
      }

      return resolvedCandidates.length > 0
        ? resolvedCandidates
        : canUseRootCandidate
          ? [rootCandidate]
          : [];
    },
    [
      canCanvasDropInsideNode,
      canvasScale,
      canvasSurface,
      resolveRootDropCandidate,
      selectedNodeSchemaId,
      selectedNodeTreeId,
      stageRef,
    ],
  );

  const chooseActiveDropCandidate = React.useCallback(
    (candidates: CanvasDropCandidate[], preferredCandidateId?: string | null) => {
      if (candidates.length === 0) {
        return null;
      }
      const preferredId = preferredCandidateId ?? activeDropCandidateIdRef.current;
      if (preferredId === 'root' && candidates[0]?.id !== 'root') {
        return candidates[0] ?? null;
      }
      return candidates.find((candidate) => candidate.id === preferredId) ?? candidates[0] ?? null;
    },
    [],
  );

  const updateCanvasDropCandidates = React.useCallback(
    (clientX: number, clientY: number) => {
      const candidates = resolveCanvasDropCandidates(clientX, clientY);
      const activeCandidate = chooseActiveDropCandidate(candidates);
      canvasDropCandidatesRef.current = candidates;
      setCanvasDropCandidates(candidates);
      activeDropCandidateIdRef.current = activeCandidate?.id ?? null;
      setActiveDropCandidateId(activeCandidate?.id ?? null);
      setCanvasDropIndicator(activeCandidate?.indicator ?? null);
      canvasDropIndicatorRef.current = activeCandidate?.indicator ?? null;
    },
    [chooseActiveDropCandidate, resolveCanvasDropCandidates],
  );

  const handleCanvasDropCandidateHover = React.useCallback((candidateId: string | null) => {
    if (!candidateId) {
      return;
    }
    const candidate = canvasDropCandidatesRef.current.find((item) => item.id === candidateId);
    if (!candidate) {
      return;
    }
    activeDropCandidateIdRef.current = candidate.id;
    setActiveDropCandidateId(candidate.id);
    setCanvasDropIndicator(candidate.indicator);
    canvasDropIndicatorRef.current = candidate.indicator;
  }, []);

  const resolveActiveCanvasDropIndicator = React.useCallback(
    (clientX: number, clientY: number): CanvasDropIndicator | null => {
      const candidates = resolveCanvasDropCandidates(clientX, clientY);
      return chooseActiveDropCandidate(candidates)?.indicator ?? null;
    },
    [chooseActiveDropCandidate, resolveCanvasDropCandidates],
  );

  const handleSidebarStartDragComponent = React.useCallback(
    (componentType: string) => {
      if (canvasReadOnly || activeCanvasTool === 'pan') {
        return;
      }
      setCanvasDragSession({
        source: 'component',
        componentType,
      });
      activeCanvasDragSessionRef.current = {
        source: 'component',
        componentType,
      };
    },
    [activeCanvasTool, canvasReadOnly],
  );

  const handleSidebarEndDragComponent = React.useCallback(() => {
    clearCanvasDragState();
  }, [clearCanvasDragState]);

  const startSelectedNodeDrag = React.useCallback(
    (dataTransfer: DataTransfer | null): boolean => {
      if (canvasReadOnly || activeCanvasTool === 'pan' || !selectedNodeTreeId || !dataTransfer) {
        return false;
      }
      dataTransfer.effectAllowed = 'move';
      dataTransfer.setData('text/plain', selectedNodeTreeId);
      dataTransfer.setData('application/x-shenbi-selected-node', selectedNodeTreeId);
      activeCanvasDragSessionRef.current = {
        source: 'selected-node',
      };
      setCanvasDragSession({
        source: 'selected-node',
      });
      return true;
    },
    [activeCanvasTool, canvasReadOnly, selectedNodeTreeId],
  );

  const handleSelectedDragStart = React.useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      if (!startSelectedNodeDrag(event.dataTransfer)) {
        event.preventDefault();
      }
    },
    [startSelectedNodeDrag],
  );

  const beginSelectedPointerDrag = React.useCallback(
    (event: SelectedPointerStartEvent, options: { force?: boolean } = {}): boolean => {
      const dragRoot = selectedNodeSchemaId
        ? canvasSurface?.findNodeElement(selectedNodeSchemaId)
        : null;
      if (
        canvasReadOnly ||
        activeCanvasTool === 'pan' ||
        !selectedNodeTreeId ||
        !selectedNodeSchemaId ||
        !canvasSurface ||
        !dragRoot ||
        !isPrimaryPointerButton(event)
      ) {
        return false;
      }
      if (!options.force && isInteractiveDragTarget(event.target, dragRoot)) {
        return false;
      }
      const dragLabel = dragRoot.getAttribute('data-shenbi-component-type') ?? 'Component';

      const coordinateSpace = getCoordinateSpace(event.currentTarget);
      const sourceWindow =
        (event.currentTarget as { ownerDocument?: Document } | null)?.ownerDocument?.defaultView ??
        canvasSurface.ownerWindow ??
        window;
      const startPoint = getHostClientPoint(event.clientX, event.clientY, coordinateSpace);

      pointerDragSessionRef.current?.cleanup();

      const handlePointerMove = (moveEvent: PointerEvent) => {
        const session = pointerDragSessionRef.current;
        if (!session || session.pointerId !== moveEvent.pointerId) {
          return;
        }

        const point = getHostClientPoint(
          moveEvent.clientX,
          moveEvent.clientY,
          session.coordinateSpace,
        );
        session.lastClientX = point.clientX;
        session.lastClientY = point.clientY;

        if (!session.active) {
          if (
            !hasPointerMovedBeyondThreshold(
              point.clientX,
              point.clientY,
              session.startClientX,
              session.startClientY,
            )
          ) {
            return;
          }
          session.active = true;
          activeCanvasDragSessionRef.current = {
            source: 'selected-node',
            componentType: dragLabel,
          };
          setCanvasDragSession({ source: 'selected-node', componentType: dragLabel });
        }

        moveEvent.preventDefault();
        setCanvasDragPreview({
          label: dragLabel,
          clientX: point.clientX,
          clientY: point.clientY,
        });
        if (isDropCandidateControlTarget(moveEvent.target)) {
          return;
        }
        updateCanvasDropCandidates(point.clientX, point.clientY);
      };

      const finishPointerDrag = (endEvent: PointerEvent) => {
        const session = pointerDragSessionRef.current;
        if (!session || session.pointerId !== endEvent.pointerId) {
          return;
        }

        const point = getHostClientPoint(
          endEvent.clientX,
          endEvent.clientY,
          session.coordinateSpace,
        );
        const shouldMove = session.active;

        if (shouldMove) {
          endEvent.preventDefault();
          const indicator =
            canvasDropIndicatorRef.current ??
            resolveActiveCanvasDropIndicator(point.clientX, point.clientY);
          if (indicator) {
            onCanvasMoveSelectedNode?.(indicator.target);
          }
        }

        session.cleanup();
        pointerDragSessionRef.current = null;
        activeCanvasDragSessionRef.current = null;
        setCanvasDragSession(null);
        setCanvasDropIndicator(null);
        canvasDropIndicatorRef.current = null;
        setCanvasDropCandidates([]);
        canvasDropCandidatesRef.current = [];
        setActiveDropCandidateId(null);
        activeDropCandidateIdRef.current = null;
        setCanvasDragPreview(null);
      };

      const cancelPointerDrag = (cancelEvent: PointerEvent) => {
        const session = pointerDragSessionRef.current;
        if (!session || session.pointerId !== cancelEvent.pointerId) {
          return;
        }
        clearCanvasDragState();
      };

      const cleanup = () => {
        sourceWindow.removeEventListener('pointermove', handlePointerMove, true);
        sourceWindow.removeEventListener('pointerup', finishPointerDrag, true);
        sourceWindow.removeEventListener('pointercancel', cancelPointerDrag, true);
      };

      pointerDragSessionRef.current = {
        pointerId: event.pointerId,
        sourceWindow,
        coordinateSpace,
        startClientX: startPoint.clientX,
        startClientY: startPoint.clientY,
        lastClientX: startPoint.clientX,
        lastClientY: startPoint.clientY,
        active: false,
        cleanup,
      };

      sourceWindow.addEventListener('pointermove', handlePointerMove, true);
      sourceWindow.addEventListener('pointerup', finishPointerDrag, true);
      sourceWindow.addEventListener('pointercancel', cancelPointerDrag, true);

      const pointerTarget = event.currentTarget as Element | null;
      try {
        pointerTarget?.setPointerCapture?.(event.pointerId);
      } catch {
        // Browsers may reject capture if the pointer is no longer active.
      }

      if (options.force) {
        event.preventDefault();
        event.stopPropagation?.();
      }
      return true;
    },
    [
      activeCanvasTool,
      canvasReadOnly,
      canvasSurface,
      clearCanvasDragState,
      getCoordinateSpace,
      getHostClientPoint,
      onCanvasMoveSelectedNode,
      resolveActiveCanvasDropIndicator,
      selectedNodeSchemaId,
      selectedNodeTreeId,
      updateCanvasDropCandidates,
    ],
  );

  const handleSelectedPointerDown = React.useCallback(
    (event: React.PointerEvent<HTMLElement>) => {
      beginSelectedPointerDrag(event, { force: true });
    },
    [beginSelectedPointerDrag],
  );

  // Attach pointer handlers to selected node element in direct and iframe mode.
  React.useEffect(() => {
    if (!canvasSurface || !selectedNodeSchemaId) {
      return;
    }

    const selectedElement = canvasSurface.findNodeElement(selectedNodeSchemaId);
    if (!(selectedElement instanceof HTMLElement)) {
      return;
    }

    const previousDraggableAttr = selectedElement.getAttribute('draggable');
    const previousDraggableMarker = selectedElement.getAttribute(
      'data-shenbi-selected-node-draggable',
    );
    const previousPointerDown = selectedElement.onpointerdown;
    const handlePointerDown = (event: Event) => {
      const pointerEvent = event as PointerEvent;
      if (pointerDragSessionRef.current?.pointerId === pointerEvent.pointerId) {
        return;
      }
      if (!beginSelectedPointerDrag(pointerEvent)) {
        return;
      }
    };
    const handleNativeDragStart = (event: Event) => {
      event.preventDefault();
    };

    selectedElement.removeAttribute('draggable');
    if (!canvasReadOnly && activeCanvasTool !== 'pan' && selectedNodeTreeId) {
      selectedElement.setAttribute('data-shenbi-selected-node-draggable', 'true');
    }
    selectedElement.onpointerdown = (event) => {
      handlePointerDown(event);
      previousPointerDown?.call(selectedElement, event);
    };
    selectedElement.addEventListener('pointerdown', handlePointerDown, true);
    selectedElement.addEventListener('dragstart', handleNativeDragStart, true);

    return () => {
      selectedElement.onpointerdown = previousPointerDown;
      selectedElement.removeEventListener('pointerdown', handlePointerDown, true);
      selectedElement.removeEventListener('dragstart', handleNativeDragStart, true);
      if (previousDraggableAttr === null) {
        selectedElement.removeAttribute('draggable');
      } else {
        selectedElement.setAttribute('draggable', previousDraggableAttr);
      }
      if (previousDraggableMarker === null) {
        selectedElement.removeAttribute('data-shenbi-selected-node-draggable');
      } else {
        selectedElement.setAttribute(
          'data-shenbi-selected-node-draggable',
          previousDraggableMarker,
        );
      }
    };
  }, [
    activeCanvasTool,
    beginSelectedPointerDrag,
    canvasReadOnly,
    canvasSurface,
    selectedNodeSchemaId,
    selectedNodeTreeId,
  ]);

  const handleCanvasDragOver = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      if (canvasReadOnly || activeCanvasTool === 'pan') {
        return;
      }
      const draggedComponentType = resolvePaletteComponentType(event.dataTransfer);
      const resolvedSession =
        canvasDragSession ??
        (draggedComponentType
          ? { source: 'component' as const, componentType: draggedComponentType }
          : null);
      if (!resolvedSession) {
        return;
      }
      activeCanvasDragSessionRef.current = resolvedSession;
      event.preventDefault();
      if (
        resolvedSession.source === 'component' &&
        resolvedSession.componentType &&
        canvasDragSession?.componentType !== resolvedSession.componentType
      ) {
        setCanvasDragSession(resolvedSession);
      }
      event.dataTransfer.dropEffect = resolvedSession.source === 'component' ? 'copy' : 'move';
      updateCanvasDropCandidates(event.clientX, event.clientY);
    },
    [
      activeCanvasTool,
      canvasDragSession,
      canvasReadOnly,
      resolvePaletteComponentType,
      updateCanvasDropCandidates,
    ],
  );

  const handleCanvasDragLeave = React.useCallback((event: React.DragEvent<HTMLElement>) => {
    const nextTarget = event.relatedTarget;
    if (nextTarget instanceof Node && event.currentTarget.contains(nextTarget)) {
      return;
    }
    setCanvasDropIndicator(null);
    canvasDropIndicatorRef.current = null;
    setCanvasDropCandidates([]);
    canvasDropCandidatesRef.current = [];
    setActiveDropCandidateId(null);
    activeDropCandidateIdRef.current = null;
  }, []);

  const handleCanvasDrop = React.useCallback(
    (event: React.DragEvent<HTMLElement>) => {
      if (canvasReadOnly || activeCanvasTool === 'pan') {
        clearCanvasDragState();
        return;
      }
      const draggedComponentType = resolvePaletteComponentType(event.dataTransfer);
      const resolvedSession =
        activeCanvasDragSessionRef.current ??
        canvasDragSession ??
        (draggedComponentType
          ? { source: 'component' as const, componentType: draggedComponentType }
          : null);
      if (!resolvedSession) {
        clearCanvasDragState();
        return;
      }
      event.preventDefault();
      const indicator =
        canvasDropIndicatorRef.current ??
        resolveActiveCanvasDropIndicator(event.clientX, event.clientY);
      if (!indicator) {
        clearCanvasDragState();
        return;
      }
      if (resolvedSession.source === 'component' && resolvedSession.componentType) {
        onCanvasInsertComponent?.(resolvedSession.componentType, indicator.target);
      } else if (resolvedSession.source === 'selected-node') {
        onCanvasMoveSelectedNode?.(indicator.target);
      }
      clearCanvasDragState();
    },
    [
      activeCanvasTool,
      canvasDragSession,
      canvasReadOnly,
      clearCanvasDragState,
      onCanvasInsertComponent,
      onCanvasMoveSelectedNode,
      resolvePaletteComponentType,
      resolveActiveCanvasDropIndicator,
    ],
  );

  return {
    canvasDragSession,
    canvasDropIndicator,
    canvasDropCandidates,
    activeDropCandidateId,
    canvasDragPreview,
    isSelectedNodeDragging,
    clearCanvasDragState,
    handleCanvasDragOver,
    handleCanvasDragLeave,
    handleCanvasDrop,
    handleSidebarStartDragComponent,
    handleSidebarEndDragComponent,
    handleSelectedDragStart,
    handleSelectedPointerDown,
    handleCanvasDropCandidateHover,
  };
}
