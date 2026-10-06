import { workflowText } from './i18n';
import { getFlowVisualBounds } from './flow-visual-bounds';
import { getViewportForBounds, type ReactFlowInstance } from '@xyflow/react';
import { toPng } from 'html-to-image';
import type {
  FlowCanvasEdge,
  FlowCanvasNode,
  FlowDocumentSchema,
  FlowInstanceDetail,
  FlowEditorMode,
} from './types';

const IMAGE_MIN_WIDTH = 1024;
const IMAGE_MIN_HEIGHT = 768;
const IMAGE_MAX_WIDTH = 4096;
const IMAGE_MAX_HEIGHT = 4096;
const IMAGE_PADDING = 160;

export type FlowExportKind = 'definition' | 'instance';

export interface FlowInstanceExportPayload {
  type: 'workflow-flow-export';
  kind: 'instance';
  exportedAt: string;
  flowInstId?: string | undefined;
  flowCode?: string | undefined;
  instance?: FlowInstanceDetail | undefined;
  document?: FlowDocumentSchema | undefined;
  graph: {
    nodes: FlowCanvasNode[];
    edges: FlowCanvasEdge[];
  };
}

export interface BuildFlowInstanceExportPayloadArgs {
  flowInstId?: string | undefined;
  instanceDetail?: FlowInstanceDetail | undefined;
  document?: FlowDocumentSchema | undefined;
  nodes: FlowCanvasNode[];
  edges: FlowCanvasEdge[];
}

export interface ExportFlowCanvasImageArgs {
  wrapper: HTMLElement | null;
  instance: ReactFlowInstance<FlowCanvasNode, FlowCanvasEdge> | null;
  fileName: string;
}

function getString(value: unknown): string {
  return typeof value === 'string'
    ? value.trim()
    : value === undefined || value === null
      ? ''
      : String(value).trim();
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

export function sanitizeFlowExportFileName(value: string): string {
  return (
    value
      .trim()
      .replace(/[\\/:*?"<>|]+/g, '-')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 120) || 'workflow-flow'
  );
}

function downloadUrl(url: string, fileName: string): void {
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = fileName;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
}

export function buildFlowExportFileName({
  kind = 'definition',
  flowInstId,
  instanceDetail,
  document,
}: {
  kind?: FlowExportKind | FlowEditorMode | undefined;
  flowInstId?: string | undefined;
  instanceDetail?: FlowInstanceDetail | undefined;
  document?: FlowDocumentSchema | undefined;
}): string {
  const instanceName = getString(instanceDetail?.flowOptName);
  const documentName = getString(document?.name);
  const documentId = getString(document?.id);
  const resolvedInstId =
    getString(flowInstId) ||
    getString(instanceDetail?.flowInstId) ||
    getString(document?.attrs.flowInstId);
  const baseName = instanceName || documentName || documentId || 'workflow-flow';
  const suffix = kind === 'instance' && resolvedInstId ? resolvedInstId : '';
  return sanitizeFlowExportFileName(suffix ? `${baseName}-${suffix}` : baseName);
}

export function buildFlowInstanceExportPayload({
  flowInstId,
  instanceDetail,
  document,
  nodes,
  edges,
}: BuildFlowInstanceExportPayloadArgs): FlowInstanceExportPayload {
  const resolvedFlowInstId =
    getString(flowInstId) ||
    getString(instanceDetail?.flowInstId) ||
    getString(document?.attrs.flowInstId);
  const flowCode = getString(document?.id) || getString(instanceDetail?.flowCode);

  return {
    type: 'workflow-flow-export',
    kind: 'instance',
    exportedAt: new Date().toISOString(),
    ...(resolvedFlowInstId ? { flowInstId: resolvedFlowInstId } : {}),
    ...(flowCode ? { flowCode } : {}),
    ...(instanceDetail ? { instance: instanceDetail } : {}),
    ...(document ? { document } : {}),
    graph: {
      nodes,
      edges,
    },
  };
}

export function downloadFlowJsonFile(payload: FlowInstanceExportPayload, fileName: string): void {
  const blob = new Blob([JSON.stringify(payload, null, 2)], {
    type: 'application/json;charset=utf-8',
  });
  const url = URL.createObjectURL(blob);
  downloadUrl(url, `${sanitizeFlowExportFileName(fileName)}.json`);
  URL.revokeObjectURL(url);
}

export async function exportFlowCanvasImage({
  wrapper,
  instance,
  fileName,
}: ExportFlowCanvasImageArgs): Promise<void> {
  const viewport = wrapper?.querySelector<HTMLElement>('.react-flow__viewport') ?? null;
  if (!wrapper || !viewport || !instance) {
    throw new Error(
      workflowText('flowexport.exportFlowCanvasImage.theWorkflowCanvasIsNotReadyYet'),
    );
  }

  const reactFlowNodes = instance.getNodes();
  if (reactFlowNodes.length === 0) {
    throw new Error(
      workflowText('flowexport.exportFlowCanvasImage.theCurrentWorkflowHasNoNodesToExport'),
    );
  }

  const bounds = getFlowVisualBounds(reactFlowNodes, instance.getEdges());
  const imageWidth = clamp(
    Math.ceil(Math.max(wrapper.clientWidth, bounds.width + IMAGE_PADDING)),
    IMAGE_MIN_WIDTH,
    IMAGE_MAX_WIDTH,
  );
  const imageHeight = clamp(
    Math.ceil(Math.max(wrapper.clientHeight, bounds.height + IMAGE_PADDING)),
    IMAGE_MIN_HEIGHT,
    IMAGE_MAX_HEIGHT,
  );
  const exportViewport = getViewportForBounds(bounds, imageWidth, imageHeight, 0.2, 2, 0.12);
  const dataUrl = await toPng(viewport, {
    backgroundColor: '#f1f5f9',
    width: imageWidth,
    height: imageHeight,
    canvasWidth: imageWidth,
    canvasHeight: imageHeight,
    pixelRatio: 2,
    cacheBust: true,
    filter: (domNode) => !domNode.classList?.contains('flow-edge__add-button'),
    style: {
      width: `${imageWidth}px`,
      height: `${imageHeight}px`,
      transform: `translate(${exportViewport.x}px, ${exportViewport.y}px) scale(${exportViewport.zoom})`,
      transformOrigin: '0 0',
    },
  });

  downloadUrl(dataUrl, `${sanitizeFlowExportFileName(fileName)}.png`);
}
