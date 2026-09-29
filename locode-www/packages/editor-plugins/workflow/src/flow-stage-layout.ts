import { preserveFlowLayoutProtection } from './flow-layout-protection';
import {
  FLOW_NODE_TYPES,
  type FlowCanvasNode,
  type FlowNodeType,
  type FlowStage,
  type FlowStageLayoutDirection,
} from './types';
import { getFlowNodeFallbackSize } from './flow-node-ports';

const FLOW_NODE_TYPE_SET = new Set<string>(FLOW_NODE_TYPES);
const DEFAULT_FLOW_GROUP_WIDTH = 360;
const DEFAULT_FLOW_GROUP_HEIGHT = 220;
export const FLOW_GROUP_INNER_PADDING = 48;
const DEFAULT_FLOW_STAGE_WIDTH = 280;
const DEFAULT_FLOW_STAGE_HEIGHT = 260;
export const FLOW_STAGE_LANE_GAP = 0;
export const FLOW_STAGE_INNER_PADDING = 48;
const FLOW_STAGE_OUTSIDE_GAP = 24;

interface StageEntry {
  stage: FlowStage;
  index: number;
  laneOrder: number;
}

interface AxisRange {
  start: number;
  end: number;
}

interface FlowRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

interface ApplyFlowDesignMembershipOptions {
  movedNodeIds?: Iterable<string> | undefined;
  preserveStageCodes?: boolean | undefined;
  compactStages?: boolean | undefined;
}

export interface FlowDesignLayoutResult {
  nodes: FlowCanvasNode[];
  stages: FlowStage[];
}

interface StageAxisDelta {
  x: number;
  y: number;
}

function isRealFlowNodeType(type: unknown): type is FlowNodeType {
  return typeof type === 'string' && FLOW_NODE_TYPE_SET.has(type);
}

function readLayoutNumber(value: unknown, fallback: number): number {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  return fallback;
}

function getNodeCenter(node: FlowCanvasNode): { x: number; y: number } {
  const size = getFlowNodeFallbackSize(node.data.nodeType);
  return {
    x: node.position.x + size.width / 2,
    y: node.position.y + size.height / 2,
  };
}

function getGroupCenter(node: FlowCanvasNode): { x: number; y: number } {
  return {
    x: node.position.x + readNodeDimension(node, 'width', DEFAULT_FLOW_GROUP_WIDTH) / 2,
    y: node.position.y + readNodeDimension(node, 'height', DEFAULT_FLOW_GROUP_HEIGHT) / 2,
  };
}

function getDesignNodeCenter(node: FlowCanvasNode): { x: number; y: number } {
  return node.data.nodeType === 'group' ? getGroupCenter(node) : getNodeCenter(node);
}

function readNodeDimension(
  node: FlowCanvasNode,
  key: 'width' | 'height',
  fallback: number,
): number {
  return readLayoutNumber(node.data.properties[key], fallback);
}

function pointInGroupBounds(point: { x: number; y: number }, node: FlowCanvasNode): boolean {
  const width = readNodeDimension(node, 'width', DEFAULT_FLOW_GROUP_WIDTH);
  const height = readNodeDimension(node, 'height', DEFAULT_FLOW_GROUP_HEIGHT);
  return (
    point.x >= node.position.x &&
    point.x <= node.position.x + width &&
    point.y >= node.position.y &&
    point.y <= node.position.y + height
  );
}

function getStageLaneOrder(stage: FlowStage, index: number): number {
  return readLayoutNumber(stage.laneOrder ?? stage.stageOrder, index + 1);
}

function getSortedStageEntries(stages: FlowStage[]): StageEntry[] {
  return stages
    .map((stage, index) => ({ stage, index, laneOrder: getStageLaneOrder(stage, index) }))
    .sort((left, right) => left.laneOrder - right.laneOrder || left.index - right.index);
}

function getStageAxisStart(
  stage: FlowStage,
  index: number,
  direction: FlowStageLayoutDirection,
): number {
  return direction === 'horizontal' ? getStageLaneX(stage, index) : getStageLaneY(stage, index);
}

function hasExplicitLayoutOrder(stage: FlowStage): boolean {
  const value = stage.laneOrder ?? stage.stageOrder;
  return typeof value === 'number' || (typeof value === 'string' && value.trim() !== '');
}

function getVisualStageEntries(
  stages: FlowStage[],
  direction: FlowStageLayoutDirection,
): StageEntry[] {
  return stages
    .map((stage, index) => ({ stage, index, laneOrder: getStageLaneOrder(stage, index) }))
    .sort((left, right) => {
      const axisDelta =
        getStageAxisStart(left.stage, left.index, direction) -
        getStageAxisStart(right.stage, right.index, direction);
      return axisDelta || left.laneOrder - right.laneOrder || left.index - right.index;
    });
}

function shouldStabilizeStageOrder(
  stages: FlowStage[],
  direction: FlowStageLayoutDirection,
): boolean {
  if (stages.length <= 1) {
    return false;
  }
  const rawOrders = stages.map((stage, index) =>
    hasExplicitLayoutOrder(stage) ? getStageLaneOrder(stage, index) : undefined,
  );
  const orderSet = new Set(rawOrders.filter((value): value is number => typeof value === 'number'));
  if (rawOrders.some((value) => value === undefined) || orderSet.size !== rawOrders.length) {
    return true;
  }
  const orderIndexes = getSortedStageEntries(stages).map((entry) => entry.index);
  const visualIndexes = getVisualStageEntries(stages, direction).map((entry) => entry.index);
  return orderIndexes.some((index, orderIndex) => index !== visualIndexes[orderIndex]);
}

function stabilizeStageOrder(
  stages: FlowStage[],
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  if (!shouldStabilizeStageOrder(stages, direction)) {
    return stages;
  }
  const laneOrderByIndex = new Map<number, number>();
  getVisualStageEntries(stages, direction).forEach((entry, index) => {
    laneOrderByIndex.set(entry.index, index + 1);
  });
  return stages.map((stage, index) => ({
    ...stage,
    laneOrder: laneOrderByIndex.get(index) ?? getStageLaneOrder(stage, index),
  }));
}

function getStageEntryByCode(entries: StageEntry[]): Map<string, StageEntry> {
  const entryByCode = new Map<string, StageEntry>();
  for (const entry of entries) {
    const stageCode = getFlowStageCode(entry.stage);
    if (stageCode) {
      entryByCode.set(stageCode, entry);
    }
  }
  return entryByCode;
}

function getStageEntryAxisCenter(entry: StageEntry, direction: FlowStageLayoutDirection): number {
  const range = getStageAxisRange(entry, direction);
  return range.start + (range.end - range.start) / 2;
}

function getStageAxisRange(entry: StageEntry, direction: FlowStageLayoutDirection): AxisRange {
  if (direction === 'horizontal') {
    const laneX = getStageLaneX(entry.stage, entry.index);
    return { start: laneX, end: laneX + getStageLaneWidth(entry.stage) };
  }
  const laneY = getStageLaneY(entry.stage, entry.index);
  return { start: laneY, end: laneY + getStageLaneHeight(entry.stage) };
}

function getPointSafeAxisRange(entry: StageEntry, direction: FlowStageLayoutDirection): AxisRange {
  const range = getStageAxisRange(entry, direction);
  const padding = Math.min(
    FLOW_STAGE_INNER_PADDING,
    Math.max(0, (range.end - range.start - 1) / 2),
  );
  return {
    start: range.start + padding,
    end: range.end - padding,
  };
}

function isPointInStageEntry(
  entry: StageEntry,
  point: { x: number; y: number },
  direction: FlowStageLayoutDirection,
  safeArea: boolean,
): boolean {
  const range = safeArea
    ? getPointSafeAxisRange(entry, direction)
    : getStageAxisRange(entry, direction);
  const value = direction === 'horizontal' ? point.x : point.y;
  return value >= range.start && value <= range.end;
}

function findStageEntryForPoint(
  entries: StageEntry[],
  point: { x: number; y: number },
  direction: FlowStageLayoutDirection,
  safeArea: boolean,
): StageEntry | undefined {
  return entries.find((entry) => isPointInStageEntry(entry, point, direction, safeArea));
}

function getNodeRect(node: FlowCanvasNode, width?: number, height?: number): FlowRect {
  const size = getFlowNodeFallbackSize(node.data.nodeType);
  return {
    x: node.position.x,
    y: node.position.y,
    width: width ?? size.width,
    height: height ?? size.height,
  };
}

function getGroupRect(node: FlowCanvasNode): FlowRect {
  return getNodeRect(
    node,
    readNodeDimension(node, 'width', DEFAULT_FLOW_GROUP_WIDTH),
    readNodeDimension(node, 'height', DEFAULT_FLOW_GROUP_HEIGHT),
  );
}

function getRectCenter(rect: FlowRect): { x: number; y: number } {
  return {
    x: rect.x + rect.width / 2,
    y: rect.y + rect.height / 2,
  };
}

function buildNodeBounds(nodes: FlowCanvasNode[]): FlowRect | null {
  if (nodes.length === 0) {
    return null;
  }
  const rects = nodes.map((node) =>
    node.data.nodeType === 'group' ? getGroupRect(node) : getNodeRect(node),
  );
  const minX = Math.min(...rects.map((rect) => rect.x));
  const minY = Math.min(...rects.map((rect) => rect.y));
  const maxX = Math.max(...rects.map((rect) => rect.x + rect.width));
  const maxY = Math.max(...rects.map((rect) => rect.y + rect.height));
  return {
    x: minX,
    y: minY,
    width: maxX - minX,
    height: maxY - minY,
  };
}

function clamp(value: number, min: number, max: number): number {
  if (max < min) {
    return min;
  }
  return Math.max(min, Math.min(value, max));
}

function getStageRectAxisClampDelta(
  rect: FlowRect,
  entry: StageEntry,
  direction: FlowStageLayoutDirection,
): { x: number; y: number } {
  const range = getStageAxisRange(entry, direction);
  if (direction === 'horizontal') {
    const maxPadding = Math.max(0, (range.end - range.start - rect.width) / 2);
    const padding = Math.min(FLOW_STAGE_INNER_PADDING, maxPadding);
    const minX = range.start + padding;
    const maxX = range.end - padding - rect.width;
    const nextX = clamp(rect.x, minX, maxX);
    return { x: nextX - rect.x, y: 0 };
  }
  const maxPadding = Math.max(0, (range.end - range.start - rect.height) / 2);
  const padding = Math.min(FLOW_STAGE_INNER_PADDING, maxPadding);
  const minY = range.start + padding;
  const maxY = range.end - padding - rect.height;
  const nextY = clamp(rect.y, minY, maxY);
  return { x: 0, y: nextY - rect.y };
}

function getStageRectLeadingClampDelta(
  rect: FlowRect,
  entry: StageEntry,
  direction: FlowStageLayoutDirection,
): { x: number; y: number } {
  const range = getStageAxisRange(entry, direction);
  if (direction === 'horizontal') {
    const maxPadding = Math.max(0, (range.end - range.start - rect.width) / 2);
    const padding = Math.min(FLOW_STAGE_INNER_PADDING, maxPadding);
    const minX = range.start + padding;
    return rect.x < minX ? { x: minX - rect.x, y: 0 } : { x: 0, y: 0 };
  }
  const maxPadding = Math.max(0, (range.end - range.start - rect.height) / 2);
  const padding = Math.min(FLOW_STAGE_INNER_PADDING, maxPadding);
  const minY = range.start + padding;
  return rect.y < minY ? { x: 0, y: minY - rect.y } : { x: 0, y: 0 };
}

function getStageRectOutsideDelta(
  rect: FlowRect,
  entry: StageEntry,
  direction: FlowStageLayoutDirection,
): { x: number; y: number } {
  const range = getStageAxisRange(entry, direction);
  if (direction === 'horizontal') {
    const beforeX = range.start - FLOW_STAGE_OUTSIDE_GAP - rect.width;
    const afterX = range.end + FLOW_STAGE_OUTSIDE_GAP;
    const nextX = Math.abs(beforeX - rect.x) <= Math.abs(afterX - rect.x) ? beforeX : afterX;
    return { x: nextX - rect.x, y: 0 };
  }
  const beforeY = range.start - FLOW_STAGE_OUTSIDE_GAP - rect.height;
  const afterY = range.end + FLOW_STAGE_OUTSIDE_GAP;
  const nextY = Math.abs(beforeY - rect.y) <= Math.abs(afterY - rect.y) ? beforeY : afterY;
  return { x: 0, y: nextY - rect.y };
}

function moveNodeByDelta(node: FlowCanvasNode, delta: { x: number; y: number }): FlowCanvasNode {
  if (delta.x === 0 && delta.y === 0) {
    return node;
  }
  return {
    ...node,
    position: {
      x: node.position.x + delta.x,
      y: node.position.y + delta.y,
    },
  };
}

function resizeGroupToContainMembers(
  group: FlowCanvasNode,
  memberNodes: FlowCanvasNode[],
): FlowCanvasNode {
  const memberBounds = buildNodeBounds(memberNodes);
  if (!memberBounds) {
    return group;
  }
  const groupRect = getGroupRect(group);
  const currentRight = groupRect.x + groupRect.width;
  const currentBottom = groupRect.y + groupRect.height;
  const requiredLeft = memberBounds.x - FLOW_GROUP_INNER_PADDING;
  const requiredTop = memberBounds.y - FLOW_GROUP_INNER_PADDING;
  const requiredRight = memberBounds.x + memberBounds.width + FLOW_GROUP_INNER_PADDING;
  const requiredBottom = memberBounds.y + memberBounds.height + FLOW_GROUP_INNER_PADDING;
  const nextX = Math.min(groupRect.x, requiredLeft);
  const nextY = Math.min(groupRect.y, requiredTop);
  const nextRight = Math.max(currentRight, requiredRight);
  const nextBottom = Math.max(currentBottom, requiredBottom);
  const nextWidth = Math.max(DEFAULT_FLOW_GROUP_WIDTH, nextRight - nextX);
  const nextHeight = Math.max(DEFAULT_FLOW_GROUP_HEIGHT, nextBottom - nextY);

  if (
    nextX === group.position.x &&
    nextY === group.position.y &&
    nextWidth === groupRect.width &&
    nextHeight === groupRect.height
  ) {
    return group;
  }
  return {
    ...group,
    position: {
      x: nextX,
      y: nextY,
    },
    data: {
      ...group.data,
      properties: {
        ...group.data.properties,
        width: nextWidth,
        height: nextHeight,
      },
    },
  };
}

function applyFlowGroupAutoBounds(nodes: FlowCanvasNode[]): FlowCanvasNode[] {
  const groups = nodes.filter((node) => node.data.nodeType === 'group');
  if (groups.length === 0) {
    return nodes;
  }
  const realNodes = nodes.filter((node) => isRealFlowNodeType(node.data.nodeType));
  const groupById = new Map<string, FlowCanvasNode>();
  for (const group of groups) {
    const memberNodes = realNodes.filter((node) => node.data.properties.groupId === group.id);
    groupById.set(group.id, resizeGroupToContainMembers(group, memberNodes));
  }
  return nodes.map((node) => groupById.get(node.id) ?? node);
}

function getFlowStageBoundsForCode(
  nodes: FlowCanvasNode[],
  stageCode: string,
  stageEntries: StageEntry[],
  direction: FlowStageLayoutDirection,
): FlowRect | null {
  const realNodes = nodes.filter((node) => isRealFlowNodeType(node.data.nodeType));
  const stageNodes = realNodes.filter(
    (node) => getNormalizedStageCode(node.data.properties.stageCode) === stageCode,
  );
  const groupNodes = nodes.filter((node) => {
    if (node.data.nodeType !== 'group') {
      return false;
    }
    const memberStageCodes = new Set(
      realNodes
        .filter((realNode) => realNode.data.properties.groupId === node.id)
        .map((realNode) => getNormalizedStageCode(realNode.data.properties.stageCode))
        .filter(Boolean),
    );
    if (memberStageCodes.size === 1) {
      return memberStageCodes.has(stageCode);
    }
    const stageEntry = findStageEntryForPoint(stageEntries, getGroupCenter(node), direction, false);
    return stageEntry ? getFlowStageCode(stageEntry.stage) === stageCode : false;
  });
  return buildNodeBounds([...stageNodes, ...groupNodes]);
}

function expandFlowStagesToFitNodes(
  stages: FlowStage[],
  nodes: FlowCanvasNode[],
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  const stageEntries = getSortedStageEntries(stages);
  let didExpand = false;
  const expandedStages = stages.map((stage, index) => {
    const stageCode = getFlowStageCode(stage);
    if (!stageCode) {
      return stage;
    }
    const bounds = getFlowStageBoundsForCode(nodes, stageCode, stageEntries, direction);
    if (!bounds) {
      return stage;
    }
    if (direction === 'horizontal') {
      const laneX = getStageLaneX(stage, index);
      const laneWidth = getStageLaneWidth(stage);
      const requiredWidth = bounds.x + bounds.width + FLOW_STAGE_INNER_PADDING - laneX;
      const nextLaneWidth = Math.max(laneWidth, requiredWidth);
      if (nextLaneWidth === laneWidth) {
        return stage;
      }
      didExpand = true;
      return {
        ...stage,
        laneWidth: nextLaneWidth,
      };
    }
    const laneY = getStageLaneY(stage, index);
    const laneHeight = getStageLaneHeight(stage);
    const requiredHeight = bounds.y + bounds.height + FLOW_STAGE_INNER_PADDING - laneY;
    const nextLaneHeight = Math.max(laneHeight, requiredHeight);
    if (nextLaneHeight === laneHeight) {
      return stage;
    }
    didExpand = true;
    return {
      ...stage,
      laneHeight: nextLaneHeight,
    };
  });
  return didExpand ? normalizeFlowStageLayouts(expandedStages, direction) : stages;
}

function getStageAxisDeltaByCode(
  previousStages: FlowStage[],
  nextStages: FlowStage[],
  direction: FlowStageLayoutDirection,
): Map<string, StageAxisDelta> {
  const previousEntriesByCode = getStageEntryByCode(
    getSortedStageEntries(stabilizeStageOrder(previousStages, direction)),
  );
  const nextEntriesByCode = getStageEntryByCode(
    getSortedStageEntries(normalizeFlowStageLayouts(nextStages, direction)),
  );
  const deltaByCode = new Map<string, StageAxisDelta>();
  for (const [stageCode, previousEntry] of previousEntriesByCode) {
    const nextEntry = nextEntriesByCode.get(stageCode);
    if (!nextEntry) {
      continue;
    }
    const previousRange = getStageAxisRange(previousEntry, direction);
    const nextRange = getStageAxisRange(nextEntry, direction);
    const axisDelta = nextRange.start - previousRange.start;
    deltaByCode.set(
      stageCode,
      direction === 'horizontal' ? { x: axisDelta, y: 0 } : { x: 0, y: axisDelta },
    );
  }
  return deltaByCode;
}

function findGroupStageCode(
  group: FlowCanvasNode,
  nodes: FlowCanvasNode[],
  previousStages: FlowStage[],
  direction: FlowStageLayoutDirection,
): string {
  const previousEntries = getSortedStageEntries(stabilizeStageOrder(previousStages, direction));
  const stageEntry = findStageEntryForPoint(
    previousEntries,
    getGroupCenter(group),
    direction,
    false,
  );
  const stageCode = stageEntry ? getFlowStageCode(stageEntry.stage) : '';
  if (stageCode) {
    return stageCode;
  }
  const internalStageCodes = new Set(
    nodes
      .filter((node) => {
        if (!isRealFlowNodeType(node.data.nodeType)) {
          return false;
        }
        return (
          node.data.properties.groupId === group.id ||
          pointInGroupBounds(getNodeCenter(node), group)
        );
      })
      .map((node) => getNormalizedStageCode(node.data.properties.stageCode))
      .filter(Boolean),
  );
  return internalStageCodes.size === 1 ? [...internalStageCodes][0]! : '';
}

function getNormalizedStageCode(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function resolveStageEntryForNode(
  node: FlowCanvasNode,
  entries: StageEntry[],
  entryByCode: Map<string, StageEntry>,
  direction: FlowStageLayoutDirection,
): StageEntry | undefined {
  const center = getDesignNodeCenter(node);
  const safeEntry = findStageEntryForPoint(entries, center, direction, true);
  if (safeEntry) {
    return safeEntry;
  }
  const currentStageCode = getNormalizedStageCode(node.data.properties.stageCode);
  const currentEntry = currentStageCode ? entryByCode.get(currentStageCode) : undefined;
  if (currentEntry && isPointInStageEntry(currentEntry, center, direction, false)) {
    return currentEntry;
  }
  return findStageEntryForPoint(entries, center, direction, false);
}

function applyStagePositionConstraint(
  node: FlowCanvasNode,
  entry: StageEntry | undefined,
  entries: StageEntry[],
  direction: FlowStageLayoutDirection,
  allowTrailingExpand = false,
): FlowCanvasNode {
  const rect = node.data.nodeType === 'group' ? getGroupRect(node) : getNodeRect(node);
  if (entry) {
    return moveNodeByDelta(
      node,
      allowTrailingExpand
        ? getStageRectLeadingClampDelta(rect, entry, direction)
        : getStageRectAxisClampDelta(rect, entry, direction),
    );
  }
  const fullEntry = findStageEntryForPoint(entries, getRectCenter(rect), direction, false);
  if (!fullEntry) {
    return node;
  }
  return moveNodeByDelta(node, getStageRectOutsideDelta(rect, fullEntry, direction));
}

export function getStageLaneX(stage: FlowStage, index: number): number {
  return readLayoutNumber(stage.laneX, 80 + index * DEFAULT_FLOW_STAGE_WIDTH);
}

export function getStageLaneWidth(stage: FlowStage): number {
  return Math.max(80, readLayoutNumber(stage.laneWidth, DEFAULT_FLOW_STAGE_WIDTH));
}

export function getStageLaneY(stage: FlowStage, index: number): number {
  return readLayoutNumber(stage.laneY, 80 + index * DEFAULT_FLOW_STAGE_HEIGHT);
}

export function getStageLaneHeight(stage: FlowStage): number {
  return Math.max(80, readLayoutNumber(stage.laneHeight, DEFAULT_FLOW_STAGE_HEIGHT));
}

export function getFlowStageCode(stage: FlowStage): string {
  return typeof stage.stageCode === 'string' ? stage.stageCode.trim() : '';
}

export function getFlowStageLayoutDirection(value: unknown): FlowStageLayoutDirection {
  return value === 'horizontal' ? 'horizontal' : 'vertical';
}

export function findFlowStageForPoint(
  stages: FlowStage[],
  point: { x: number; y: number },
  direction: FlowStageLayoutDirection = 'vertical',
): FlowStage | undefined {
  return findStageEntryForPoint(getSortedStageEntries(stages), point, direction, true)?.stage;
}

export function buildStageLayoutPatch(
  stage: FlowStage,
  index: number,
  direction: FlowStageLayoutDirection,
): Record<string, number> {
  if (direction === 'horizontal') {
    return {
      laneX: getStageLaneX(stage, index),
      laneWidth: getStageLaneWidth(stage),
    };
  }
  return {
    laneY: getStageLaneY(stage, index),
    laneHeight: getStageLaneHeight(stage),
  };
}

export function normalizeFlowStageLayouts(
  stages: FlowStage[],
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  let nextAxisStart: number | undefined;
  return getSortedStageEntries(stages).map(({ stage, index }, sortedIndex) => {
    if (direction === 'horizontal') {
      const laneWidth = getStageLaneWidth(stage);
      const laneX = nextAxisStart ?? getStageLaneX(stage, index);
      nextAxisStart = laneX + laneWidth + FLOW_STAGE_LANE_GAP;
      return {
        ...stage,
        laneX,
        laneWidth,
        laneOrder: sortedIndex + 1,
      };
    }
    const laneHeight = getStageLaneHeight(stage);
    const laneY = nextAxisStart ?? getStageLaneY(stage, index);
    nextAxisStart = laneY + laneHeight + FLOW_STAGE_LANE_GAP;
    return {
      ...stage,
      laneY,
      laneHeight,
      laneOrder: sortedIndex + 1,
    };
  });
}

export function resizeFlowStageLayout(
  stages: FlowStage[],
  stageCode: string,
  patch: Record<string, unknown>,
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  const normalizedStageCode = stageCode.trim();
  const stableStages = stabilizeStageOrder(stages, direction);
  const patchedStages = stableStages.map((stage) =>
    normalizedStageCode && getFlowStageCode(stage) === normalizedStageCode
      ? { ...stage, ...patch }
      : stage,
  );
  const nextStageByIndex = new Map<number, FlowStage>();
  let nextAxisStart: number | undefined;
  getSortedStageEntries(patchedStages).forEach(({ stage, index }, sortedIndex) => {
    const laneOrder = stage.laneOrder ?? stage.stageOrder ?? sortedIndex + 1;
    if (direction === 'horizontal') {
      const laneWidth = getStageLaneWidth(stage);
      const laneX = nextAxisStart ?? getStageLaneX(stage, index);
      nextAxisStart = laneX + laneWidth + FLOW_STAGE_LANE_GAP;
      nextStageByIndex.set(index, {
        ...stage,
        laneX,
        laneWidth,
        laneOrder,
      });
      return;
    }
    const laneHeight = getStageLaneHeight(stage);
    const laneY = nextAxisStart ?? getStageLaneY(stage, index);
    nextAxisStart = laneY + laneHeight + FLOW_STAGE_LANE_GAP;
    nextStageByIndex.set(index, {
      ...stage,
      laneY,
      laneHeight,
      laneOrder,
    });
  });
  return patchedStages.map((stage, index) => nextStageByIndex.get(index) ?? stage);
}

export function resizeFlowStageDividerLayout(
  stages: FlowStage[],
  dividerIndex: number,
  delta: number,
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  const packStagesByOrder = (inputStages: FlowStage[]): FlowStage[] => {
    const packedStageByIndex = new Map<number, FlowStage>();
    let nextAxisStart: number | undefined;
    getSortedStageEntries(inputStages).forEach(({ stage, index }, sortedIndex) => {
      if (direction === 'horizontal') {
        const laneWidth = getStageLaneWidth(stage);
        const laneX = nextAxisStart ?? getStageLaneX(stage, index);
        nextAxisStart = laneX + laneWidth + FLOW_STAGE_LANE_GAP;
        packedStageByIndex.set(index, {
          ...stage,
          laneX,
          laneWidth,
          laneOrder: sortedIndex + 1,
        });
        return;
      }
      const laneHeight = getStageLaneHeight(stage);
      const laneY = nextAxisStart ?? getStageLaneY(stage, index);
      nextAxisStart = laneY + laneHeight + FLOW_STAGE_LANE_GAP;
      packedStageByIndex.set(index, {
        ...stage,
        laneY,
        laneHeight,
        laneOrder: sortedIndex + 1,
      });
    });
    return inputStages.map((stage, index) => packedStageByIndex.get(index) ?? stage);
  };

  const normalizedStages = packStagesByOrder(stabilizeStageOrder(stages, direction));
  const entries = getSortedStageEntries(normalizedStages);
  if (entries.length === 0) {
    return normalizedStages;
  }
  const targetDividerIndex = Math.round(clamp(dividerIndex, 0, entries.length));
  const axisDelta = Math.round(delta);
  if (axisDelta === 0) {
    return normalizedStages;
  }
  const nextStageByIndex = new Map<number, FlowStage>();
  const minLaneSize = 80;

  if (targetDividerIndex === 0) {
    const firstEntry = entries[0]!;
    if (direction === 'horizontal') {
      const laneWidth = getStageLaneWidth(firstEntry.stage);
      const clampedDelta = Math.min(axisDelta, laneWidth - minLaneSize);
      nextStageByIndex.set(firstEntry.index, {
        ...firstEntry.stage,
        laneX: getStageLaneX(firstEntry.stage, firstEntry.index) + clampedDelta,
        laneWidth: laneWidth - clampedDelta,
      });
    } else {
      const laneHeight = getStageLaneHeight(firstEntry.stage);
      const clampedDelta = Math.min(axisDelta, laneHeight - minLaneSize);
      nextStageByIndex.set(firstEntry.index, {
        ...firstEntry.stage,
        laneY: getStageLaneY(firstEntry.stage, firstEntry.index) + clampedDelta,
        laneHeight: laneHeight - clampedDelta,
      });
    }
    return packStagesByOrder(
      normalizedStages.map((stage, index) => nextStageByIndex.get(index) ?? stage),
    );
  }

  if (targetDividerIndex === entries.length) {
    const lastEntry = entries[entries.length - 1]!;
    if (direction === 'horizontal') {
      const laneWidth = getStageLaneWidth(lastEntry.stage);
      const clampedDelta = Math.max(axisDelta, minLaneSize - laneWidth);
      nextStageByIndex.set(lastEntry.index, {
        ...lastEntry.stage,
        laneWidth: laneWidth + clampedDelta,
      });
    } else {
      const laneHeight = getStageLaneHeight(lastEntry.stage);
      const clampedDelta = Math.max(axisDelta, minLaneSize - laneHeight);
      nextStageByIndex.set(lastEntry.index, {
        ...lastEntry.stage,
        laneHeight: laneHeight + clampedDelta,
      });
    }
    return packStagesByOrder(
      normalizedStages.map((stage, index) => nextStageByIndex.get(index) ?? stage),
    );
  }

  const previousEntry = entries[targetDividerIndex - 1]!;
  const nextEntry = entries[targetDividerIndex]!;
  if (direction === 'horizontal') {
    const previousWidth = getStageLaneWidth(previousEntry.stage);
    const nextWidth = getStageLaneWidth(nextEntry.stage);
    const clampedDelta = clamp(axisDelta, minLaneSize - previousWidth, nextWidth - minLaneSize);
    nextStageByIndex.set(previousEntry.index, {
      ...previousEntry.stage,
      laneWidth: previousWidth + clampedDelta,
    });
    nextStageByIndex.set(nextEntry.index, {
      ...nextEntry.stage,
      laneX: getStageLaneX(nextEntry.stage, nextEntry.index) + clampedDelta,
      laneWidth: nextWidth - clampedDelta,
    });
  } else {
    const previousHeight = getStageLaneHeight(previousEntry.stage);
    const nextHeight = getStageLaneHeight(nextEntry.stage);
    const clampedDelta = clamp(axisDelta, minLaneSize - previousHeight, nextHeight - minLaneSize);
    nextStageByIndex.set(previousEntry.index, {
      ...previousEntry.stage,
      laneHeight: previousHeight + clampedDelta,
    });
    nextStageByIndex.set(nextEntry.index, {
      ...nextEntry.stage,
      laneY: getStageLaneY(nextEntry.stage, nextEntry.index) + clampedDelta,
      laneHeight: nextHeight - clampedDelta,
    });
  }

  return packStagesByOrder(
    normalizedStages.map((stage, index) => nextStageByIndex.get(index) ?? stage),
  );
}

export function reorderFlowStageLayouts(
  stages: FlowStage[],
  stageCode: string,
  draggedAxisCenter: number,
  direction: FlowStageLayoutDirection,
): FlowStage[] {
  const normalizedStageCode = stageCode.trim();
  if (!normalizedStageCode) {
    return normalizeFlowStageLayouts(stages, direction);
  }
  const normalizedStages = normalizeFlowStageLayouts(stages, direction);
  const entries = getSortedStageEntries(normalizedStages);
  const activeEntry = entries.find(
    (entry) => getFlowStageCode(entry.stage) === normalizedStageCode,
  );
  if (!activeEntry) {
    return normalizedStages;
  }
  const inactiveEntries = entries.filter((entry) => entry !== activeEntry);
  const targetIndex = inactiveEntries.filter(
    (entry) => draggedAxisCenter > getStageEntryAxisCenter(entry, direction),
  ).length;
  const baseAxisStart = entries.length > 0 ? getStageAxisRange(entries[0]!, direction).start : 80;
  const reorderedStages = [
    ...inactiveEntries.slice(0, targetIndex).map((entry) => entry.stage),
    activeEntry.stage,
    ...inactiveEntries.slice(targetIndex).map((entry) => entry.stage),
  ].map((stage, index) => ({
    ...stage,
    ...(index === 0
      ? direction === 'horizontal'
        ? { laneX: baseAxisStart }
        : { laneY: baseAxisStart }
      : {}),
    laneOrder: index + 1,
  }));
  return normalizeFlowStageLayouts(reorderedStages, direction);
}

export function moveFlowNodesWithStageLayout(
  nodes: FlowCanvasNode[],
  previousStages: FlowStage[],
  nextStages: FlowStage[],
  direction: FlowStageLayoutDirection,
): FlowCanvasNode[] {
  const deltaByStageCode = getStageAxisDeltaByCode(previousStages, nextStages, direction);
  const groups = nodes.filter((node) => node.data.nodeType === 'group');
  const groupDeltaById = new Map<string, StageAxisDelta>();
  for (const group of groups) {
    const stageCode = findGroupStageCode(group, nodes, previousStages, direction);
    const delta = stageCode ? deltaByStageCode.get(stageCode) : undefined;
    if (delta && (delta.x !== 0 || delta.y !== 0)) {
      groupDeltaById.set(group.id, delta);
    }
  }
  const movedNodes = nodes.map((node) => {
    if (node.data.nodeType === 'group') {
      return moveNodeByDelta(node, groupDeltaById.get(node.id) ?? { x: 0, y: 0 });
    }
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
    const groupId = getNormalizedStageCode(node.data.properties.groupId);
    const explicitGroupDelta = groupId ? groupDeltaById.get(groupId) : undefined;
    const implicitGroup = explicitGroupDelta
      ? undefined
      : groups.find((group) => pointInGroupBounds(getNodeCenter(node), group));
    const implicitGroupDelta = implicitGroup ? groupDeltaById.get(implicitGroup.id) : undefined;
    const stageCode = getNormalizedStageCode(node.data.properties.stageCode);
    const stageDelta = stageCode ? deltaByStageCode.get(stageCode) : undefined;
    return moveNodeByDelta(
      node,
      explicitGroupDelta ?? implicitGroupDelta ?? stageDelta ?? { x: 0, y: 0 },
    );
  });
  return applyFlowDesignMembershipNodes(movedNodes, nextStages, direction);
}

export function findFlowStageForPointByAttrs(
  stages: FlowStage[],
  point: { x: number; y: number },
  stageLayoutDirection: unknown,
): FlowStage | undefined {
  return findFlowStageForPoint(stages, point, getFlowStageLayoutDirection(stageLayoutDirection));
}

export function isPointInFlowStageLane(
  stage: FlowStage,
  index: number,
  point: { x: number; y: number },
  direction: FlowStageLayoutDirection,
): boolean {
  if (direction === 'horizontal') {
    const laneX = getStageLaneX(stage, index);
    return point.x >= laneX && point.x <= laneX + getStageLaneWidth(stage);
  }
  const laneY = getStageLaneY(stage, index);
  return point.y >= laneY && point.y <= laneY + getStageLaneHeight(stage);
}

export function clearFlowStageCodeFromNodes(
  nodes: FlowCanvasNode[],
  stageCode: string,
): FlowCanvasNode[] {
  const normalizedStageCode = stageCode.trim();
  if (!normalizedStageCode) {
    return nodes;
  }
  return nodes.map((node) => {
    if (
      !isRealFlowNodeType(node.data.nodeType) ||
      node.data.properties.stageCode !== normalizedStageCode
    ) {
      return node;
    }
    return {
      ...node,
      data: {
        ...node.data,
        properties: {
          ...node.data.properties,
          stageCode: '',
        },
      },
    };
  });
}

function applyFlowDesignMembershipNodes(
  nodes: FlowCanvasNode[],
  stages: FlowStage[],
  direction: FlowStageLayoutDirection = 'vertical',
  options: ApplyFlowDesignMembershipOptions = {},
): FlowCanvasNode[] {
  const stageEntries = getSortedStageEntries(stages);
  const stageEntryByCode = getStageEntryByCode(stageEntries);
  const movedNodeIds = new Set(options.movedNodeIds ?? []);
  const preserveStageCodes = options.preserveStageCodes === true;
  const nodesById = new Map(nodes.map((node) => [node.id, node]));
  const groups = nodes.filter((node) => node.data.nodeType === 'group');
  const originalGroupById = new Map(groups.map((group) => [group.id, group]));
  const adjustedGroupById = new Map<string, FlowCanvasNode>();
  const groupDeltaById = new Map<string, { x: number; y: number }>();
  const groupStageCodeById = new Map<string, string>();

  for (const group of groups) {
    const stageEntry = resolveStageEntryForNode(group, stageEntries, stageEntryByCode, direction);
    const adjustedGroup = applyStagePositionConstraint(
      group,
      stageEntry,
      stageEntries,
      direction,
      true,
    );
    adjustedGroupById.set(group.id, adjustedGroup);
    groupDeltaById.set(group.id, {
      x: adjustedGroup.position.x - group.position.x,
      y: adjustedGroup.position.y - group.position.y,
    });
    const stageCode = stageEntry ? getFlowStageCode(stageEntry.stage) : '';
    if (stageCode) {
      groupStageCodeById.set(group.id, stageCode);
    }
  }

  const movedRealNodes = [...movedNodeIds]
    .map((nodeId) => nodesById.get(nodeId))
    .filter((node): node is FlowCanvasNode =>
      Boolean(node && isRealFlowNodeType(node.data.nodeType)),
    );
  const movedBatch = movedRealNodes.length > 1 ? buildNodeBounds(movedRealNodes) : null;
  const movedBatchCenter = movedBatch ? getRectCenter(movedBatch) : null;
  const movedBatchGroup =
    movedBatchCenter && movedBatch
      ? groups.find((group) =>
          pointInGroupBounds(movedBatchCenter, adjustedGroupById.get(group.id) ?? group),
        )
      : undefined;
  const movedBatchEntry = movedBatch
    ? findStageEntryForPoint(stageEntries, movedBatchCenter!, direction, true)
    : undefined;
  const movedBatchCurrentStageCodes = new Set(
    movedRealNodes
      .map((node) => getNormalizedStageCode(node.data.properties.stageCode))
      .filter(Boolean),
  );
  const movedBatchCurrentEntry =
    movedBatch && !movedBatchEntry && movedBatchCurrentStageCodes.size === 1
      ? stageEntryByCode.get([...movedBatchCurrentStageCodes][0]!)
      : undefined;
  const movedBatchResolvedEntry =
    movedBatch &&
    movedBatchCurrentEntry &&
    isPointInStageEntry(movedBatchCurrentEntry, movedBatchCenter!, direction, false)
      ? movedBatchCurrentEntry
      : movedBatchEntry;
  const movedBatchFullEntry =
    movedBatch && !movedBatchResolvedEntry
      ? findStageEntryForPoint(stageEntries, movedBatchCenter!, direction, false)
      : undefined;
  const movedBatchDelta =
    movedBatch && movedBatchResolvedEntry
      ? getStageRectLeadingClampDelta(movedBatch, movedBatchResolvedEntry, direction)
      : movedBatch && movedBatchFullEntry
        ? getStageRectOutsideDelta(movedBatch, movedBatchFullEntry, direction)
        : { x: 0, y: 0 };
  const movedBatchStageCode = movedBatchResolvedEntry
    ? getFlowStageCode(movedBatchResolvedEntry.stage)
    : '';

  function resolveGroupForNode(node: FlowCanvasNode): FlowCanvasNode | undefined {
    if (movedBatch && movedNodeIds.has(node.id)) {
      return movedBatchGroup
        ? (adjustedGroupById.get(movedBatchGroup.id) ?? movedBatchGroup)
        : undefined;
    }
    const explicitGroupId = getNormalizedStageCode(node.data.properties.groupId);
    if (explicitGroupId) {
      const explicitGroup =
        adjustedGroupById.get(explicitGroupId) ?? originalGroupById.get(explicitGroupId);
      if (
        explicitGroup &&
        (!movedNodeIds.has(node.id) || pointInGroupBounds(getNodeCenter(node), explicitGroup))
      ) {
        return explicitGroup;
      }
    }
    const center = getNodeCenter(node);
    const originalGroup = groups.find((group) => pointInGroupBounds(center, group));
    return originalGroup ? (adjustedGroupById.get(originalGroup.id) ?? originalGroup) : undefined;
  }

  const nextNodes = nodes.map((node) => {
    if (node.data.nodeType === 'group') {
      return adjustedGroupById.get(node.id) ?? node;
    }
    if (!isRealFlowNodeType(node.data.nodeType)) {
      return node;
    }
    const group = resolveGroupForNode(node);
    const groupStageCode = group ? groupStageCodeById.get(group.id) : '';
    let nextNode = node;
    if (group) {
      nextNode = moveNodeByDelta(nextNode, groupDeltaById.get(group.id) ?? { x: 0, y: 0 });
    } else if (movedBatch && movedNodeIds.has(node.id)) {
      nextNode = moveNodeByDelta(nextNode, movedBatchDelta);
    }
    const currentStageCode = getNormalizedStageCode(nextNode.data.properties.stageCode);
    const stageEntry =
      groupStageCode || (movedBatch && movedNodeIds.has(node.id))
        ? undefined
        : preserveStageCodes
          ? currentStageCode
            ? stageEntryByCode.get(currentStageCode)
            : undefined
          : resolveStageEntryForNode(nextNode, stageEntries, stageEntryByCode, direction);
    if (!groupStageCode && !(movedBatch && movedNodeIds.has(node.id))) {
      nextNode = applyStagePositionConstraint(nextNode, stageEntry, stageEntries, direction, true);
    }
    const nextStageCode = preserveStageCodes
      ? groupStageCode || currentStageCode
      : groupStageCode ||
        (movedBatch && movedNodeIds.has(node.id)
          ? movedBatchStageCode
          : stageEntry
            ? getFlowStageCode(stageEntry.stage)
            : '');
    return {
      ...nextNode,
      data: {
        ...nextNode.data,
        properties: {
          ...nextNode.data.properties,
          groupId: group?.id ?? '',
          stageCode: nextStageCode,
        },
      },
    };
  });
  return applyFlowGroupAutoBounds(nextNodes);
}

export function applyFlowDesignLayout(
  nodes: FlowCanvasNode[],
  stages: FlowStage[],
  direction: FlowStageLayoutDirection = 'vertical',
  options: ApplyFlowDesignMembershipOptions = {},
): FlowDesignLayoutResult {
  const nextNodes = applyFlowDesignMembershipNodes(nodes, stages, direction, options);
  if (options.compactStages === true) {
    return preserveFlowLayoutProtection(nodes, nextNodes, stages, stages);
  }
  const nextStages = expandFlowStagesToFitNodes(stages, nextNodes, direction);
  if (nextStages === stages) {
    return preserveFlowLayoutProtection(nodes, nextNodes, stages, stages);
  }
  return preserveFlowLayoutProtection(
    nodes,
    moveFlowNodesWithStageLayout(nextNodes, stages, nextStages, direction),
    stages,
    nextStages,
  );
}

export function applyFlowDesignMembership(
  nodes: FlowCanvasNode[],
  stages: FlowStage[],
  direction: FlowStageLayoutDirection = 'vertical',
  options: ApplyFlowDesignMembershipOptions = {},
): FlowCanvasNode[] {
  return applyFlowDesignLayout(nodes, stages, direction, options).nodes;
}
