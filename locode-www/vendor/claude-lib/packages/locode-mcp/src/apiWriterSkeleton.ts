import { parseLocodeApiWriterWorkOrder } from './apiWriterWorkOrder.js';
import type { LocodeGatewayDocument } from './gatewayDraft.js';

export interface LocodeApiWriterSkeleton {
  authoringOnly: true;
  nativeSaved: false;
  businessLogic: 'pending';
  api: LocodeGatewayDocument;
  immutablePaths: string[];
  pendingFields: string[];
}

/** Pure authoring scaffold. Authenticated native scope/absence checks belong to its host. */
export function createLocodeApiWriterSkeleton(input: unknown): LocodeApiWriterSkeleton {
  const order = parseLocodeApiWriterWorkOrder(input);
  if (order.target.mode !== 'create')
    throw new Error('API authoring skeletons require create mode; edit the exact existing graph.');
  const rootType = order.contract.requestBody?.schema;
  const bodyType =
    rootType && typeof rootType === 'object' && !Array.isArray(rootType)
      ? (rootType as Record<string, unknown>).type
      : undefined;
  // Gateway metadata currently defines obj/file; other schema roots need reviewed handling.
  const requestBodyType = bodyType === 'object' ? 'obj' : undefined;
  return {
    authoringOnly: true,
    nativeSaved: false,
    businessLogic: 'pending',
    api: {
      id: order.target.fileId,
      name: order.target.name,
      type: 'api-gateway',
      meta: {
        moduleId: order.moduleId,
        taskType: ({ GET: 'G', POST: 'P', PUT: 'U', DELETE: 'D' } as const)[order.request.method],
        routeUrl: order.request.path,
        ...(requestBodyType ? { requestBodyType } : {}),
      },
      nodes: [
        {
          id: 'start',
          kind: 'start',
          label: 'Start',
          position: { x: 0, y: 0 },
          config: { httpMethod: order.request.method, path: order.request.path },
        },
        { id: 'end', kind: 'end', label: 'End', position: { x: 480, y: 0 }, config: {} },
      ],
      edges: [],
      extProps: {
        params: structuredClone(order.contract.parameters),
        ...(order.contract.requestBody
          ? { requestBody: structuredClone(order.contract.requestBody) }
          : {}),
        responses: structuredClone(order.contract.responses),
        'x-agent': { execution: { effect: order.contract.effect } },
      },
    },
    immutablePaths: [
      '/id',
      '/name',
      '/type',
      '/meta/moduleId',
      '/meta/taskType',
      '/meta/routeUrl',
      '/nodes/0/config/httpMethod',
      '/nodes/0/config/path',
      '/extProps/params',
      '/extProps/requestBody',
      '/extProps/responses',
      '/extProps/x-agent/execution/effect',
    ],
    pendingFields: [
      'businessNodes',
      'businessEdges',
      'endOutput',
      ...(order.contract.requestBody && !requestBodyType ? ['requestBodyRoot'] : []),
    ],
  };
}
