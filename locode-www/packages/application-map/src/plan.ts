import type {
  ApplicationMapApiContract,
  ApplicationMapEdge,
  ApplicationMapFeaturePoint,
  ApplicationMapGraph,
  ApplicationMapImplementationResource,
  ApplicationMapMenuItem,
  ApplicationMapMenuNode,
  ApplicationMapNode,
  ApplicationMapPoint,
  ApplicationMapState,
  ApplicationMapSurfaceNode,
} from './types';

export type ApplicationMapPlanMode = 'document' | 'continue';
export type ApplicationMapPlanStatus = 'active' | 'paused' | 'conflicted' | 'discarded' | 'staged';
export type ApplicationMapPlanNodeStatus = 'waiting' | 'generating' | 'completed' | 'failed';

export interface ApplicationMapPlanScope {
  rootNodeIds?: string[] | undefined;
  featureIds?: string[] | undefined;
  menuItemIds?: string[] | undefined;
}

export interface ApplicationMapPlanNodeProgress {
  status: ApplicationMapPlanNodeStatus;
  attempt: number;
  error?: string | undefined;
  updatedAt: string;
}

export interface ApplicationMapPlanFeatureInput {
  id: string;
  title: string;
  descriptionMarkdown: string;
  implementationResourceIds?: string[] | undefined;
}

export interface ApplicationMapPlanSurfaceInput {
  id: string;
  kind?: 'surface' | undefined;
  title?: string | undefined;
  descriptionMarkdown?: string | undefined;
  surfaceKind?: ApplicationMapSurfaceNode['surfaceKind'] | undefined;
  pageType?: string | undefined;
  position?: ApplicationMapPoint | undefined;
  features?: ApplicationMapPlanFeatureInput[] | undefined;
}

export interface ApplicationMapPlanMenuItemInput {
  id: string;
  parentItemId?: string | undefined;
  title: string;
  descriptionMarkdown: string;
}

export interface ApplicationMapPlanMenuInput {
  id: string;
  kind: 'menu';
  title?: string | undefined;
  descriptionMarkdown?: string | undefined;
  position?: ApplicationMapPoint | undefined;
  items?: ApplicationMapPlanMenuItemInput[] | undefined;
}

export type ApplicationMapPlanNodeInput =
  | ApplicationMapPlanSurfaceInput
  | ApplicationMapPlanMenuInput;

export interface ApplicationMapPlanEdgeInput {
  id: string;
  source: string;
  target: string;
  relation: ApplicationMapEdge['relation'];
  sourceFeatureId?: string | undefined;
  sourceMenuItemId?: string | undefined;
  label?: string | undefined;
}

export interface ApplicationMapPlanResourceInput {
  id: string;
  title: string;
  descriptionMarkdown?: string | undefined;
  contract?: ApplicationMapApiContract | undefined;
}

export interface ApplicationMapPlanPatch {
  patchId: string;
  expectedProposalRevision: number;
  node: ApplicationMapPlanNodeInput;
  edges?: ApplicationMapPlanEdgeInput[] | undefined;
  implementationResources?: ApplicationMapPlanResourceInput[] | undefined;
  nodeStatus?:
    | Extract<ApplicationMapPlanNodeStatus, 'generating' | 'completed' | 'failed'>
    | undefined;
  error?: string | undefined;
}

export interface ApplicationMapPlanPatchLogEntry {
  patchId: string;
  proposalRevision: number;
  nodeId: string;
  appliedAt: string;
  patch: ApplicationMapPlanPatch;
}

export interface ApplicationMapPlanSession {
  planId: string;
  applicationId: string;
  baseRevision: number;
  proposalRevision: number;
  mode: ApplicationMapPlanMode;
  scope: ApplicationMapPlanScope;
  requirementsSummary: string;
  status: ApplicationMapPlanStatus;
  baseGraph: ApplicationMapGraph;
  proposal: ApplicationMapGraph;
  /** Stable surface processing order captured from the initial skeleton. */
  nodeOrder: string[];
  /** The only surface that may be changed by the next incremental patch. */
  activeNodeId?: string | undefined;
  nodeStates: Record<string, ApplicationMapPlanNodeProgress>;
  patchLog: ApplicationMapPlanPatchLogEntry[];
  conflicts: string[];
  /** Review stage created after the proposal is complete; present only while awaiting commit. */
  stageId?: string | undefined;
  createdAt: string;
  updatedAt: string;
  expiresAt: string;
}

export interface BeginApplicationMapPlanInput {
  planId: string;
  state: ApplicationMapState;
  mode: ApplicationMapPlanMode;
  scope?: ApplicationMapPlanScope | undefined;
  requirementsSummary?: string | undefined;
  initialProposal?: ApplicationMapGraph | undefined;
  now?: number | undefined;
}

const PLAN_TTL_MS = 24 * 60 * 60 * 1000;

function clone<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function assertNonBlank(value: string, name: string): string {
  const normalized = value.trim();
  if (!normalized) throw new Error(`${name} must not be blank`);
  return normalized;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

function assertString(value: unknown, path: string, optional = false): void {
  if (optional && value === undefined) return;
  if (typeof value !== 'string') {
    throw new Error(`Invalid application map plan patch: ${path} must be a string`);
  }
}

function assertStringArray(value: unknown, path: string): void {
  if (value === undefined) return;
  if (!Array.isArray(value) || value.some((item) => typeof item !== 'string')) {
    throw new Error(`Invalid application map plan patch: ${path} must be an array of strings`);
  }
}

function assertPlanFeatureInput(value: unknown, path: string): void {
  if (!isRecord(value)) {
    throw new Error(`Invalid application map plan patch: ${path} must be an object`);
  }
  assertString(value.id, `${path}.id`);
  assertString(value.title, `${path}.title`);
  assertString(value.descriptionMarkdown, `${path}.descriptionMarkdown`);
  assertStringArray(value.implementationResourceIds, `${path}.implementationResourceIds`);
}

function assertPlanMenuItemInput(value: unknown, path: string): void {
  if (!isRecord(value)) {
    throw new Error(`Invalid application map plan patch: ${path} must be an object`);
  }
  assertString(value.id, `${path}.id`);
  assertString(value.parentItemId, `${path}.parentItemId`, true);
  assertString(value.title, `${path}.title`);
  assertString(value.descriptionMarkdown, `${path}.descriptionMarkdown`);
}

function assertPlanEdgeInput(value: unknown, path: string): void {
  if (!isRecord(value)) {
    throw new Error(`Invalid application map plan patch: ${path} must be an object`);
  }
  assertString(value.id, `${path}.id`);
  assertString(value.source, `${path}.source`);
  assertString(value.target, `${path}.target`);
  if (!['contains', 'routes', 'opens', 'navigates', 'custom'].includes(String(value.relation))) {
    throw new Error(
      `Invalid application map plan patch: ${path}.relation must be contains, routes, opens, navigates, or custom`,
    );
  }
  assertString(value.sourceFeatureId, `${path}.sourceFeatureId`, true);
  assertString(value.sourceMenuItemId, `${path}.sourceMenuItemId`, true);
  if (value.sourceFeatureId !== undefined && value.sourceMenuItemId !== undefined) {
    throw new Error(
      `Invalid application map plan patch: ${path} cannot contain both sourceFeatureId and sourceMenuItemId`,
    );
  }
  assertString(value.label, `${path}.label`, true);
}

function assertPlanResourceInput(value: unknown, path: string): void {
  if (!isRecord(value)) {
    throw new Error(`Invalid application map plan patch: ${path} must be an object`);
  }
  assertString(value.id, `${path}.id`);
  assertString(value.title, `${path}.title`);
  assertString(value.descriptionMarkdown, `${path}.descriptionMarkdown`, true);
  if (value.contract !== undefined) {
    if (!isRecord(value.contract)) {
      throw new Error(`Invalid application map plan patch: ${path}.contract must be an object`);
    }
    for (const field of ['method', 'path', 'requestSummary', 'responseSummary'] as const) {
      assertString(value.contract[field], `${path}.contract.${field}`, true);
    }
  }
}

/** Validate data received across an untyped AI-tool boundary before domain logic reads it. */
export function assertApplicationMapPlanPatch(
  value: unknown,
): asserts value is ApplicationMapPlanPatch {
  if (!isRecord(value)) {
    throw new Error('Invalid application map plan patch: patch must be an object');
  }
  assertString(value.patchId, 'patch.patchId');
  if (
    typeof value.expectedProposalRevision !== 'number' ||
    !Number.isInteger(value.expectedProposalRevision) ||
    value.expectedProposalRevision < 0
  ) {
    throw new Error(
      'Invalid application map plan patch: patch.expectedProposalRevision must be a non-negative integer',
    );
  }
  if (!isRecord(value.node)) {
    throw new Error(
      'Invalid application map plan patch: patch.node is required and must be an object',
    );
  }
  assertString(value.node.id, 'patch.node.id');
  if (
    value.node.kind !== undefined &&
    value.node.kind !== 'surface' &&
    value.node.kind !== 'menu'
  ) {
    throw new Error('Invalid application map plan patch: patch.node.kind must be surface or menu');
  }
  assertString(value.node.title, 'patch.node.title', true);
  assertString(value.node.descriptionMarkdown, 'patch.node.descriptionMarkdown', true);
  if (value.node.kind !== 'menu') {
    assertString(value.node.pageType, 'patch.node.pageType', true);
    if (
      value.node.surfaceKind !== undefined &&
      !['page', 'modal', 'drawer'].includes(String(value.node.surfaceKind))
    ) {
      throw new Error(
        'Invalid application map plan patch: patch.node.surfaceKind must be page, modal, or drawer',
      );
    }
  }
  if (value.node.position !== undefined) {
    const position = value.node.position;
    if (
      !isRecord(position) ||
      typeof position.x !== 'number' ||
      !Number.isFinite(position.x) ||
      typeof position.y !== 'number' ||
      !Number.isFinite(position.y)
    ) {
      throw new Error(
        'Invalid application map plan patch: patch.node.position must contain finite x and y numbers',
      );
    }
  }
  if (value.node.kind === 'menu' && value.node.items !== undefined) {
    if (!Array.isArray(value.node.items)) {
      throw new Error('Invalid application map plan patch: patch.node.items must be an array');
    }
    value.node.items.forEach((item, index) =>
      assertPlanMenuItemInput(item, `patch.node.items[${index}]`),
    );
  }
  if (
    value.node.kind === 'menu' &&
    (value.node.features !== undefined ||
      value.node.pageType !== undefined ||
      value.node.surfaceKind !== undefined)
  ) {
    throw new Error('Invalid application map plan patch: menu nodes cannot contain surface fields');
  }
  if (value.node.kind !== 'menu' && value.node.items !== undefined) {
    throw new Error('Invalid application map plan patch: surface nodes cannot contain menu items');
  }
  if (value.node.kind !== 'menu' && value.node.features !== undefined) {
    if (!Array.isArray(value.node.features)) {
      throw new Error('Invalid application map plan patch: patch.node.features must be an array');
    }
    value.node.features.forEach((feature, index) =>
      assertPlanFeatureInput(feature, `patch.node.features[${index}]`),
    );
  }
  if (value.edges !== undefined) {
    if (!Array.isArray(value.edges)) {
      throw new Error('Invalid application map plan patch: patch.edges must be an array');
    }
    value.edges.forEach((edge, index) => assertPlanEdgeInput(edge, `patch.edges[${index}]`));
  }
  if (value.implementationResources !== undefined) {
    if (!Array.isArray(value.implementationResources)) {
      throw new Error(
        'Invalid application map plan patch: patch.implementationResources must be an array',
      );
    }
    value.implementationResources.forEach((resource, index) =>
      assertPlanResourceInput(resource, `patch.implementationResources[${index}]`),
    );
  }
  if (
    value.nodeStatus !== undefined &&
    !['generating', 'completed', 'failed'].includes(String(value.nodeStatus))
  ) {
    throw new Error(
      'Invalid application map plan patch: patch.nodeStatus must be generating, completed, or failed',
    );
  }
  assertString(value.error, 'patch.error', true);
}

function assertSafePlanningPayload(value: unknown): void {
  if (!value || typeof value !== 'object') return;
  if (Array.isArray(value)) {
    for (const item of value) assertSafePlanningPayload(item);
    return;
  }
  for (const [key, item] of Object.entries(value)) {
    if (key === 'binding' || key === 'observed') {
      throw new Error(`AI planning patches cannot modify or fabricate ${key}`);
    }
    assertSafePlanningPayload(item);
  }
}

function normalizeScope(scope: ApplicationMapPlanScope | undefined): ApplicationMapPlanScope {
  const normalize = (items: string[] | undefined) => [
    ...new Set((items ?? []).map((item) => item.trim()).filter(Boolean)),
  ];
  const rootNodeIds = normalize(scope?.rootNodeIds);
  const featureIds = normalize(scope?.featureIds);
  const menuItemIds = normalize(scope?.menuItemIds);
  return {
    ...(rootNodeIds.length > 0 ? { rootNodeIds } : {}),
    ...(featureIds.length > 0 ? { featureIds } : {}),
    ...(menuItemIds.length > 0 ? { menuItemIds } : {}),
  };
}

function isPlanEditableNode(
  node: ApplicationMapNode,
): node is ApplicationMapSurfaceNode | ApplicationMapMenuNode {
  return node.kind === 'surface' || node.kind === 'menu';
}

function createInitialNodeQueue(
  graph: ApplicationMapGraph,
  now: string,
  mode: ApplicationMapPlanMode,
  scope: ApplicationMapPlanScope,
) {
  const allowed =
    mode === 'continue' && (scope.rootNodeIds?.length ?? 0) > 0
      ? collectContinuationNodeIds(graph, scope.rootNodeIds!)
      : undefined;
  const selectedFeatureOwners = new Set(
    graph.nodes
      .filter(
        (node): node is ApplicationMapSurfaceNode =>
          node.kind === 'surface' &&
          node.features.some((feature) => scope.featureIds?.includes(feature.id)),
      )
      .map((node) => node.id),
  );
  const selectedMenuOwners = new Set(
    graph.nodes
      .filter(
        (node): node is ApplicationMapMenuNode =>
          node.kind === 'menu' && node.items.some((item) => scope.menuItemIds?.includes(item.id)),
      )
      .map((node) => node.id),
  );
  const hasChildScope = selectedFeatureOwners.size > 0 || selectedMenuOwners.size > 0;
  const nodeOrder = graph.nodes
    .filter(
      (node) =>
        isPlanEditableNode(node) &&
        (!allowed || allowed.has(node.id)) &&
        (!hasChildScope || selectedFeatureOwners.has(node.id) || selectedMenuOwners.has(node.id)),
    )
    .map((node) => node.id);
  const activeNodeId = nodeOrder[0];
  const nodeStates = Object.fromEntries(
    nodeOrder.map(
      (nodeId) =>
        [
          nodeId,
          {
            status: nodeId === activeNodeId ? ('generating' as const) : ('waiting' as const),
            attempt: nodeId === activeNodeId ? 1 : 0,
            updatedAt: now,
          },
        ] as const,
    ),
  );
  return { nodeOrder, activeNodeId, nodeStates };
}

function assertInitialProposalSkeleton(
  baseGraph: ApplicationMapGraph,
  proposal: ApplicationMapGraph,
): void {
  const assertUnchanged = (name: string, left: unknown, right: unknown) => {
    if (!isSameValue(left, right)) {
      throw new Error(`Initial plan proposal must be a lightweight skeleton: ${name} is protected`);
    }
  };
  assertUnchanged(
    'implementationResources',
    baseGraph.implementationResources,
    proposal.implementationResources,
  );
  assertUnchanged('ignoredSourceKeys', baseGraph.ignoredSourceKeys, proposal.ignoredSourceKeys);
  assertUnchanged('diagnostics', baseGraph.diagnostics, proposal.diagnostics);
  assertUnchanged('unlinkedResources', baseGraph.unlinkedResources, proposal.unlinkedResources);

  const proposalNodes = new Map(proposal.nodes.map((node) => [node.id, node]));
  for (const baseNode of baseGraph.nodes) {
    if (!proposalNodes.has(baseNode.id)) {
      throw new Error(`Initial plan proposal cannot remove existing node ${baseNode.id}`);
    }
  }
  const baseNodes = new Map(baseGraph.nodes.map((node) => [node.id, node]));
  for (const node of proposal.nodes) {
    const baseNode = baseNodes.get(node.id);
    if (!baseNode) {
      if (node.binding || node.observed) {
        throw new Error(`Initial skeleton node ${node.id} cannot fabricate binding or observed`);
      }
      if (node.descriptionMarkdown.trim()) {
        throw new Error(`Initial skeleton node ${node.id} cannot include a detailed description`);
      }
      if (node.syncStatus !== 'planned') {
        throw new Error(`Initial skeleton node ${node.id} must use syncStatus planned`);
      }
      if (node.kind === 'surface') {
        if (node.features.length > 0 || node.pageType) {
          throw new Error(
            `Initial skeleton surface ${node.id} cannot include features or pageType`,
          );
        }
      } else if (node.kind === 'menu' && node.items.length > 0) {
        throw new Error(`Initial skeleton menu ${node.id} cannot include menu items`);
      }
      continue;
    }
    if (baseNode.kind !== node.kind) {
      throw new Error(`Initial plan proposal cannot change node kind for ${node.id}`);
    }
    assertUnchanged(`node ${node.id} binding`, baseNode.binding, node.binding);
    assertUnchanged(`node ${node.id} observed`, baseNode.observed, node.observed);
    assertUnchanged(
      `node ${node.id} descriptionMarkdown`,
      baseNode.descriptionMarkdown,
      node.descriptionMarkdown,
    );
    if (baseNode.kind === 'surface' && node.kind === 'surface') {
      assertUnchanged(`node ${node.id} features`, baseNode.features, node.features);
      assertUnchanged(`node ${node.id} pageType`, baseNode.pageType, node.pageType);
      assertUnchanged(`node ${node.id} surfaceKind`, baseNode.surfaceKind, node.surfaceKind);
    } else if (baseNode.kind === 'menu' && node.kind === 'menu') {
      assertUnchanged(`node ${node.id} items`, baseNode.items, node.items);
    }
  }

  const proposalEdges = new Map(proposal.edges.map((edge) => [edge.id, edge]));
  for (const baseEdge of baseGraph.edges) {
    const proposalEdge = proposalEdges.get(baseEdge.id);
    if (!proposalEdge || !isSameValue(baseEdge, proposalEdge)) {
      throw new Error(`Initial plan proposal cannot remove or modify existing edge ${baseEdge.id}`);
    }
  }
  const baseEdgeIds = new Set(baseGraph.edges.map((edge) => edge.id));
  for (const edge of proposal.edges) {
    if (!baseEdgeIds.has(edge.id)) {
      if (edge.sourceFeatureId || edge.sourceMenuItemId) {
        throw new Error(`Initial skeleton edge ${edge.id} cannot reference a child item`);
      }
      if (edge.origin !== 'ai' || (edge.syncStatus && edge.syncStatus !== 'planned')) {
        throw new Error(`Initial skeleton edge ${edge.id} must be an AI planned relation`);
      }
    }
  }
}

export function beginApplicationMapPlan(
  input: BeginApplicationMapPlanInput,
): ApplicationMapPlanSession {
  const nowValue = input.now ?? Date.now();
  const timestamp = new Date(nowValue).toISOString();
  const proposal = clone(input.initialProposal ?? input.state.draft);
  const scope = normalizeScope(input.scope);
  if (proposal.applicationId !== input.state.draft.applicationId) {
    throw new Error('Initial plan proposal belongs to a different application');
  }
  if (input.initialProposal) assertInitialProposalSkeleton(input.state.draft, proposal);
  const queue = createInitialNodeQueue(proposal, timestamp, input.mode, scope);
  if (input.mode === 'document' && queue.nodeOrder.length === 0) {
    throw new Error(
      'Document planning requires an initialProposal with at least one surface or menu tree in the planning skeleton',
    );
  }
  return {
    planId: assertNonBlank(input.planId, 'planId'),
    applicationId: input.state.draft.applicationId,
    baseRevision: input.state.revision,
    proposalRevision: 0,
    mode: input.mode,
    scope,
    requirementsSummary: (input.requirementsSummary ?? '').trim(),
    status: 'active',
    baseGraph: clone(input.state.draft),
    proposal,
    nodeOrder: queue.nodeOrder,
    ...(queue.activeNodeId ? { activeNodeId: queue.activeNodeId } : {}),
    nodeStates: queue.nodeStates,
    patchLog: [],
    conflicts: [],
    createdAt: timestamp,
    updatedAt: timestamp,
    expiresAt: new Date(nowValue + PLAN_TTL_MS).toISOString(),
  };
}

function collectContinuationNodeIds(graph: ApplicationMapGraph, rootNodeIds: readonly string[]) {
  const allowed = new Set(rootNodeIds);
  const outgoing = new Map<string, string[]>();
  for (const edge of graph.edges) {
    const bucket = outgoing.get(edge.source);
    if (bucket) bucket.push(edge.target);
    else outgoing.set(edge.source, [edge.target]);
  }
  const queue = [...rootNodeIds];
  for (let index = 0; index < queue.length; index += 1) {
    for (const target of outgoing.get(queue[index]!) ?? []) {
      if (allowed.has(target)) continue;
      allowed.add(target);
      queue.push(target);
    }
  }
  return allowed;
}

function assertPatchInScope(session: ApplicationMapPlanSession, patch: ApplicationMapPlanPatch) {
  if (session.mode !== 'continue') return;
  const roots = session.scope.rootNodeIds ?? [];
  if (roots.length === 0) throw new Error('Continue plans require at least one root node');
  const allowed = collectContinuationNodeIds(session.proposal, roots);
  if (allowed.has(patch.node.id)) return;
  const introducesFromAllowed = (patch.edges ?? []).some(
    (edge) => edge.target === patch.node.id && allowed.has(edge.source),
  );
  if (!introducesFromAllowed) {
    throw new Error(`Node ${patch.node.id} is outside the selected continuation branch`);
  }
}

function applyFeatureInputs(
  current: ApplicationMapSurfaceNode,
  features: ApplicationMapPlanFeatureInput[] | undefined,
): ApplicationMapFeaturePoint[] {
  if (!features) return current.features;
  const previousById = new Map(current.features.map((feature) => [feature.id, feature]));
  return features.map((input) => {
    const previous = previousById.get(assertNonBlank(input.id, 'feature.id'));
    return {
      ...(previous ?? {
        id: input.id,
        origin: 'ai' as const,
        syncStatus: 'planned' as const,
      }),
      title: assertNonBlank(input.title, `feature ${input.id} title`),
      descriptionMarkdown: input.descriptionMarkdown,
      ...(input.implementationResourceIds
        ? { implementationResourceIds: [...new Set(input.implementationResourceIds)] }
        : previous?.implementationResourceIds
          ? { implementationResourceIds: previous.implementationResourceIds }
          : {}),
    };
  });
}

function applySurfaceInput(
  graph: ApplicationMapGraph,
  input: ApplicationMapPlanSurfaceInput,
): ApplicationMapSurfaceNode {
  const current = graph.nodes.find((node) => node.id === input.id);
  if (current && current.kind !== 'surface') {
    throw new Error(`Plan patch node ${input.id} is not a page surface`);
  }
  const base: ApplicationMapSurfaceNode = current ?? {
    id: assertNonBlank(input.id, 'node.id'),
    kind: 'surface',
    surfaceKind: 'page',
    title: assertNonBlank(input.title ?? '', 'node.title'),
    descriptionMarkdown: input.descriptionMarkdown ?? '',
    position: clone(input.position ?? { x: 0, y: 0 }),
    features: [],
    syncStatus: 'planned',
  };
  const next: ApplicationMapSurfaceNode = {
    ...base,
    surfaceKind: input.surfaceKind ?? base.surfaceKind,
    ...(input.title !== undefined ? { title: assertNonBlank(input.title, 'node.title') } : {}),
    ...(input.descriptionMarkdown !== undefined
      ? { descriptionMarkdown: input.descriptionMarkdown }
      : {}),
    ...(input.position ? { position: clone(input.position) } : {}),
    features: applyFeatureInputs(base, input.features),
  };
  if (input.pageType !== undefined) {
    const pageType = input.pageType.trim();
    if (pageType) next.pageType = pageType;
    else delete next.pageType;
  }
  return next;
}

function applyMenuItemInputs(
  current: ApplicationMapMenuNode,
  items: ApplicationMapPlanMenuItemInput[] | undefined,
): ApplicationMapMenuItem[] {
  if (!items) return current.items;
  const previousById = new Map(current.items.map((item) => [item.id, item]));
  const next = items.map((input) => {
    const id = assertNonBlank(input.id, 'menuItem.id');
    const previous = previousById.get(id);
    const result: ApplicationMapMenuItem = {
      ...(previous ?? {
        id,
        origin: 'ai' as const,
        syncStatus: 'planned' as const,
      }),
      title: assertNonBlank(input.title, `menuItem ${id} title`),
      descriptionMarkdown: input.descriptionMarkdown,
      ...(input.parentItemId
        ? { parentItemId: assertNonBlank(input.parentItemId, `menuItem ${id} parentItemId`) }
        : {}),
    };
    if (!input.parentItemId) delete result.parentItemId;
    return result;
  });
  const ids = new Set<string>();
  for (const item of next) {
    if (ids.has(item.id)) throw new Error(`Duplicate menu item id ${item.id}`);
    ids.add(item.id);
  }
  for (const item of next) {
    if (item.parentItemId && !ids.has(item.parentItemId)) {
      throw new Error(`Menu item ${item.id} references missing parent ${item.parentItemId}`);
    }
    const ancestors = new Set([item.id]);
    let parentId = item.parentItemId;
    while (parentId) {
      if (ancestors.has(parentId))
        throw new Error(`Menu item hierarchy contains a cycle at ${item.id}`);
      ancestors.add(parentId);
      parentId = next.find((candidate) => candidate.id === parentId)?.parentItemId;
    }
  }
  return next;
}

function applyMenuInput(
  graph: ApplicationMapGraph,
  input: ApplicationMapPlanMenuInput,
): ApplicationMapMenuNode {
  const current = graph.nodes.find((node) => node.id === input.id);
  if (current && current.kind !== 'menu') {
    throw new Error(`Plan patch node ${input.id} is not a menu tree`);
  }
  const base: ApplicationMapMenuNode = current ?? {
    id: assertNonBlank(input.id, 'node.id'),
    kind: 'menu',
    title: assertNonBlank(input.title ?? '', 'node.title'),
    descriptionMarkdown: input.descriptionMarkdown ?? '',
    position: clone(input.position ?? { x: 0, y: 0 }),
    items: [],
    syncStatus: 'planned',
  };
  return {
    ...base,
    ...(input.title !== undefined ? { title: assertNonBlank(input.title, 'node.title') } : {}),
    ...(input.descriptionMarkdown !== undefined
      ? { descriptionMarkdown: input.descriptionMarkdown }
      : {}),
    ...(input.position ? { position: clone(input.position) } : {}),
    items: applyMenuItemInputs(base, input.items),
  };
}

function applyPlanNodeInput(
  graph: ApplicationMapGraph,
  input: ApplicationMapPlanNodeInput,
): ApplicationMapSurfaceNode | ApplicationMapMenuNode {
  const current = graph.nodes.find((node) => node.id === input.id);
  const requestedKind = input.kind ?? current?.kind ?? 'surface';
  if (requestedKind === 'menu') return applyMenuInput(graph, input as ApplicationMapPlanMenuInput);
  return applySurfaceInput(graph, input as ApplicationMapPlanSurfaceInput);
}

function applyResourceInputs(
  graph: ApplicationMapGraph,
  inputs: ApplicationMapPlanResourceInput[] | undefined,
) {
  if (!inputs) return;
  const indexById = new Map(
    graph.implementationResources.map((resource, index) => [resource.id, index]),
  );
  for (const input of inputs) {
    const id = assertNonBlank(input.id, 'implementationResource.id');
    const index = indexById.get(id);
    const previous = index === undefined ? undefined : graph.implementationResources[index];
    const next: ApplicationMapImplementationResource = {
      ...(previous ?? { id, kind: 'api' as const, syncStatus: 'planned' as const }),
      title: assertNonBlank(input.title, `implementationResource ${id} title`),
      ...(input.descriptionMarkdown !== undefined
        ? { descriptionMarkdown: input.descriptionMarkdown }
        : {}),
      ...(input.contract ? { contract: clone(input.contract) } : {}),
      origin: previous?.origin ?? 'ai',
    };
    if (index === undefined) {
      indexById.set(id, graph.implementationResources.length);
      graph.implementationResources.push(next);
    } else graph.implementationResources[index] = next;
  }
}

function applyEdgeInputs(
  graph: ApplicationMapGraph,
  inputs: ApplicationMapPlanEdgeInput[] | undefined,
) {
  if (!inputs) return;
  const nodeIds = new Set(graph.nodes.map((node) => node.id));
  const indexById = new Map(graph.edges.map((edge, index) => [edge.id, index]));
  for (const input of inputs) {
    if (!nodeIds.has(input.source) || !nodeIds.has(input.target)) {
      throw new Error(`Plan edge ${input.id} references a missing node`);
    }
    const index = indexById.get(input.id);
    const previous = index === undefined ? undefined : graph.edges[index];
    const next: ApplicationMapEdge = {
      ...(previous ?? { id: assertNonBlank(input.id, 'edge.id'), origin: 'ai' as const }),
      source: input.source,
      target: input.target,
      relation: input.relation,
      ...(input.sourceFeatureId ? { sourceFeatureId: input.sourceFeatureId } : {}),
      ...(input.sourceMenuItemId ? { sourceMenuItemId: input.sourceMenuItemId } : {}),
      ...(input.label !== undefined ? { label: input.label } : {}),
      syncStatus: previous?.syncStatus ?? 'planned',
    };
    if (!input.sourceFeatureId) delete next.sourceFeatureId;
    if (!input.sourceMenuItemId) delete next.sourceMenuItemId;
    if (index === undefined) {
      indexById.set(next.id, graph.edges.length);
      graph.edges.push(next);
    } else graph.edges[index] = next;
  }
}

function normalizePlanNodeOrder(session: ApplicationMapPlanSession): string[] {
  const persistedOrder = (session as ApplicationMapPlanSession & { nodeOrder?: string[] })
    .nodeOrder;
  const editableNodeIds = new Set(
    session.proposal.nodes.filter(isPlanEditableNode).map((node) => node.id),
  );
  const ordered = (persistedOrder ?? [])
    .map((nodeId) => nodeId.trim())
    .filter(
      (nodeId, index, items) => editableNodeIds.has(nodeId) && items.indexOf(nodeId) === index,
    );
  for (const node of session.proposal.nodes) {
    if (isPlanEditableNode(node) && node.id in session.nodeStates && !ordered.includes(node.id)) {
      ordered.push(node.id);
    }
  }
  return ordered;
}

export function normalizeApplicationMapPlanSession(
  session: ApplicationMapPlanSession,
): ApplicationMapPlanSession {
  const normalized = clone(session);
  const nodeOrder = normalizePlanNodeOrder(normalized);
  const persistedActiveNodeId = (
    normalized as ApplicationMapPlanSession & { activeNodeId?: string }
  ).activeNodeId;
  let activeNodeId =
    persistedActiveNodeId &&
    nodeOrder.includes(persistedActiveNodeId) &&
    normalized.nodeStates[persistedActiveNodeId]?.status !== 'completed'
      ? persistedActiveNodeId
      : nodeOrder.find((nodeId) => normalized.nodeStates[nodeId]?.status !== 'completed');
  normalized.nodeOrder = nodeOrder;
  normalized.nodeStates = Object.fromEntries(
    nodeOrder.map((nodeId) => [
      nodeId,
      normalized.nodeStates[nodeId] ?? {
        status: 'waiting',
        attempt: 0,
        updatedAt: normalized.updatedAt,
      },
    ]),
  );
  if (normalized.status === 'active' && activeNodeId) {
    const progress = normalized.nodeStates[activeNodeId]!;
    if (progress.status === 'waiting') {
      normalized.nodeStates[activeNodeId] = {
        status: 'generating',
        attempt: Math.max(1, progress.attempt),
        updatedAt: progress.updatedAt,
      };
    }
  }
  if (activeNodeId) normalized.activeNodeId = activeNodeId;
  else {
    delete normalized.activeNodeId;
  }
  return normalized;
}

function assertPatchOwnership(
  session: ApplicationMapPlanSession,
  patch: ApplicationMapPlanPatch,
  node: ApplicationMapSurfaceNode | ApplicationMapMenuNode,
): void {
  const activeNodeId = session.activeNodeId;
  if (!activeNodeId || patch.node.id !== activeNodeId) {
    throw new Error(
      `Plan patch is out of order: current node is ${activeNodeId ?? 'none'}, received ${patch.node.id}`,
    );
  }
  if (!session.nodeOrder.includes(patch.node.id)) {
    throw new Error(`Node ${patch.node.id} is not part of the stable planning queue`);
  }
  const featureIds = new Set(
    node.kind === 'surface' ? node.features.map((feature) => feature.id) : [],
  );
  const menuItemIds = new Set(node.kind === 'menu' ? node.items.map((item) => item.id) : []);
  const ownedResourceIds = new Set(
    node.kind === 'surface'
      ? node.features.flatMap((feature) => feature.implementationResourceIds ?? [])
      : [],
  );
  if (node.kind === 'menu' && (patch.implementationResources?.length ?? 0) > 0) {
    throw new Error(`Menu tree ${node.id} cannot own implementation resources`);
  }
  for (const resource of patch.implementationResources ?? []) {
    if (!ownedResourceIds.has(resource.id)) {
      throw new Error(
        `Implementation resource ${resource.id} is not referenced by a feature of node ${node.id}`,
      );
    }
  }
  for (const edge of patch.edges ?? []) {
    if (edge.source !== node.id && edge.target !== node.id) {
      throw new Error(`Plan edge ${edge.id} is outside current node ${node.id}`);
    }
    if (
      edge.sourceFeatureId &&
      (node.kind !== 'surface' || edge.source !== node.id || !featureIds.has(edge.sourceFeatureId))
    ) {
      throw new Error(
        `Plan edge ${edge.id} sourceFeatureId must belong to current node ${node.id}`,
      );
    }
    if (
      edge.sourceMenuItemId &&
      (node.kind !== 'menu' || edge.source !== node.id || !menuItemIds.has(edge.sourceMenuItemId))
    ) {
      throw new Error(
        `Plan edge ${edge.id} sourceMenuItemId must belong to current node ${node.id}`,
      );
    }
  }
}

export function applyApplicationMapPlanPatch(
  session: ApplicationMapPlanSession,
  patch: ApplicationMapPlanPatch,
  now = Date.now(),
): ApplicationMapPlanSession {
  assertApplicationMapPlanPatch(patch);
  assertSafePlanningPayload(patch);
  const currentSession = normalizeApplicationMapPlanSession(session);
  if (Date.parse(currentSession.expiresAt) <= now) {
    throw new Error('Application map plan has expired');
  }
  const replay = currentSession.patchLog.find((entry) => entry.patchId === patch.patchId);
  if (replay) {
    if (!isSameValue(replay.patch, patch)) {
      throw new Error(`Patch id ${patch.patchId} was already used with different content`);
    }
    return currentSession;
  }
  if (currentSession.status !== 'active') {
    throw new Error(`Application map plan is ${currentSession.status}`);
  }
  if (patch.expectedProposalRevision !== currentSession.proposalRevision) {
    throw new Error(
      `Proposal revision is stale: expected ${patch.expectedProposalRevision}, current ${currentSession.proposalRevision}`,
    );
  }
  if (patch.nodeStatus === 'generating') {
    throw new Error('A planning patch must complete or fail the current node');
  }
  assertNonBlank(patch.patchId, 'patchId');
  assertPatchInScope(currentSession, patch);
  const proposal = clone(currentSession.proposal);
  const plannedNode = applyPlanNodeInput(proposal, patch.node);
  assertPatchOwnership(currentSession, patch, plannedNode);
  const nodeIndex = proposal.nodes.findIndex((node) => node.id === plannedNode.id);
  if (nodeIndex < 0) {
    throw new Error(`Current planning node ${plannedNode.id} is missing from the initial skeleton`);
  }
  proposal.nodes[nodeIndex] = plannedNode;
  applyResourceInputs(proposal, patch.implementationResources);
  const implementationResourceIds = new Set(
    proposal.implementationResources.map((resource) => resource.id),
  );
  for (const feature of plannedNode.kind === 'surface' ? plannedNode.features : []) {
    for (const resourceId of feature.implementationResourceIds ?? []) {
      if (!implementationResourceIds.has(resourceId)) {
        throw new Error(
          `Feature ${feature.id} references missing implementation resource ${resourceId}`,
        );
      }
    }
  }
  applyEdgeInputs(proposal, patch.edges);
  const timestamp = new Date(now).toISOString();
  const proposalRevision = currentSession.proposalRevision + 1;
  const status = patch.nodeStatus ?? 'completed';
  const currentProgress = currentSession.nodeStates[plannedNode.id]!;
  const nextNodeId =
    status === 'completed'
      ? currentSession.nodeOrder.find(
          (nodeId) =>
            nodeId !== plannedNode.id && currentSession.nodeStates[nodeId]?.status !== 'completed',
        )
      : plannedNode.id;
  const nodeStates = {
    ...currentSession.nodeStates,
    [plannedNode.id]: {
      status,
      attempt: currentProgress.attempt,
      ...(status === 'failed'
        ? { error: patch.error?.trim() || '当前页面规划失败，可重试后继续。' }
        : {}),
      updatedAt: timestamp,
    },
  };
  if (status === 'completed' && nextNodeId) {
    const nextProgress = nodeStates[nextNodeId]!;
    nodeStates[nextNodeId] = {
      status: 'generating',
      attempt: nextProgress.attempt + 1,
      updatedAt: timestamp,
    };
  }
  return {
    ...currentSession,
    proposal,
    proposalRevision,
    ...(nextNodeId ? { activeNodeId: nextNodeId } : { activeNodeId: undefined }),
    status: status === 'failed' ? 'paused' : currentSession.status,
    nodeStates,
    patchLog: [
      ...currentSession.patchLog,
      {
        patchId: patch.patchId,
        proposalRevision,
        nodeId: plannedNode.id,
        appliedAt: timestamp,
        patch: clone(patch),
      },
    ],
    updatedAt: timestamp,
    expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
  };
}

export function controlApplicationMapPlan(
  session: ApplicationMapPlanSession,
  action: 'pause' | 'resume' | 'discard',
  now = Date.now(),
): ApplicationMapPlanSession {
  const currentSession = normalizeApplicationMapPlanSession(session);
  if (
    currentSession.status === 'discarded' ||
    (currentSession.status === 'staged' && action !== 'discard')
  ) {
    return currentSession;
  }
  if (action === 'resume' && currentSession.status === 'conflicted') {
    throw new Error('Resolve plan conflicts before resuming');
  }
  const timestamp = new Date(now).toISOString();
  if (action === 'discard') {
    return {
      ...currentSession,
      status: 'discarded',
      updatedAt: timestamp,
      expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
    };
  }
  const activeNodeId =
    currentSession.activeNodeId ??
    currentSession.nodeOrder.find(
      (nodeId) => currentSession.nodeStates[nodeId]?.status !== 'completed',
    );
  const nodeStates = { ...currentSession.nodeStates };
  if (activeNodeId) {
    const progress = nodeStates[activeNodeId]!;
    nodeStates[activeNodeId] =
      action === 'pause'
        ? {
            status: progress.status === 'generating' ? 'waiting' : progress.status,
            attempt: progress.attempt,
            ...(progress.error ? { error: progress.error } : {}),
            updatedAt: timestamp,
          }
        : {
            status: 'generating',
            attempt: progress.attempt + 1,
            updatedAt: timestamp,
          };
  }
  return {
    ...currentSession,
    status: action === 'pause' ? 'paused' : 'active',
    ...(activeNodeId ? { activeNodeId } : { activeNodeId: undefined }),
    nodeStates,
    updatedAt: timestamp,
    expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
  };
}

export function failApplicationMapPlanActiveNode(
  session: ApplicationMapPlanSession,
  error: string,
  now = Date.now(),
): ApplicationMapPlanSession {
  const currentSession = normalizeApplicationMapPlanSession(session);
  const activeNodeId = currentSession.activeNodeId;
  if (
    currentSession.status !== 'active' ||
    !activeNodeId ||
    currentSession.nodeStates[activeNodeId]?.status !== 'generating'
  ) {
    return currentSession;
  }
  const timestamp = new Date(now).toISOString();
  const progress = currentSession.nodeStates[activeNodeId]!;
  return {
    ...currentSession,
    status: 'paused',
    nodeStates: {
      ...currentSession.nodeStates,
      [activeNodeId]: {
        status: 'failed',
        attempt: progress.attempt,
        error: error.trim() || '模型运行异常结束，可重试当前页面。',
        updatedAt: timestamp,
      },
    },
    updatedAt: timestamp,
    expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
  };
}

function isSameValue(left: unknown, right: unknown): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

function collectPlanRebaseConflicts(
  session: ApplicationMapPlanSession,
  latest: ApplicationMapGraph,
): string[] {
  const conflicts = new Set<string>();
  const baseNodes = new Map(session.baseGraph.nodes.map((item) => [item.id, item]));
  const latestNodes = new Map(latest.nodes.map((item) => [item.id, item]));
  const baseEdges = new Map(session.baseGraph.edges.map((item) => [item.id, item]));
  const latestEdges = new Map(latest.edges.map((item) => [item.id, item]));
  const baseResources = new Map(
    session.baseGraph.implementationResources.map((item) => [item.id, item]),
  );
  const latestResources = new Map(latest.implementationResources.map((item) => [item.id, item]));
  const addIfChanged = (path: string, left: unknown, right: unknown) => {
    if (!isSameValue(left, right)) conflicts.add(path);
  };

  for (const entry of session.patchLog) {
    const input = entry.patch.node;
    const baseNode = baseNodes.get(input.id);
    const latestNode = latestNodes.get(input.id);
    if (Boolean(baseNode) !== Boolean(latestNode) || latestNode?.kind !== baseNode?.kind) {
      conflicts.add(`node:${input.id}`);
    } else if (
      baseNode?.kind === 'surface' &&
      latestNode?.kind === 'surface' &&
      input.kind !== 'menu'
    ) {
      const surfaceInput = input as ApplicationMapPlanSurfaceInput;
      if (surfaceInput.title !== undefined) {
        addIfChanged(`node:${input.id}:title`, baseNode.title, latestNode.title);
      }
      if (surfaceInput.descriptionMarkdown !== undefined) {
        addIfChanged(
          `node:${input.id}:descriptionMarkdown`,
          baseNode.descriptionMarkdown,
          latestNode.descriptionMarkdown,
        );
      }
      if (surfaceInput.surfaceKind !== undefined) {
        addIfChanged(`node:${input.id}:surfaceKind`, baseNode.surfaceKind, latestNode.surfaceKind);
      }
      if (surfaceInput.pageType !== undefined) {
        addIfChanged(`node:${input.id}:pageType`, baseNode.pageType, latestNode.pageType);
      }
      if (surfaceInput.position !== undefined) {
        addIfChanged(`node:${input.id}:position`, baseNode.position, latestNode.position);
      }
      if (surfaceInput.features !== undefined) {
        const baseFeatures = new Map(baseNode.features.map((item) => [item.id, item]));
        const latestFeatures = new Map(latestNode.features.map((item) => [item.id, item]));
        addIfChanged(
          `node:${input.id}:featureOrder`,
          baseNode.features.map((item) => item.id),
          latestNode.features.map((item) => item.id),
        );
        const inputIds = new Set(surfaceInput.features.map((item) => item.id));
        for (const featureInput of surfaceInput.features) {
          const baseFeature = baseFeatures.get(featureInput.id);
          const latestFeature = latestFeatures.get(featureInput.id);
          if (Boolean(baseFeature) !== Boolean(latestFeature)) {
            conflicts.add(`feature:${featureInput.id}`);
            continue;
          }
          addIfChanged(
            `feature:${featureInput.id}:title`,
            baseFeature?.title,
            latestFeature?.title,
          );
          addIfChanged(
            `feature:${featureInput.id}:descriptionMarkdown`,
            baseFeature?.descriptionMarkdown,
            latestFeature?.descriptionMarkdown,
          );
          if (featureInput.implementationResourceIds !== undefined) {
            addIfChanged(
              `feature:${featureInput.id}:implementationResourceIds`,
              baseFeature?.implementationResourceIds,
              latestFeature?.implementationResourceIds,
            );
          }
        }
        for (const [featureId, baseFeature] of baseFeatures) {
          if (inputIds.has(featureId)) continue;
          addIfChanged(`feature:${featureId}`, baseFeature, latestFeatures.get(featureId));
        }
      }
    } else if (baseNode?.kind === 'menu' && latestNode?.kind === 'menu' && input.kind === 'menu') {
      if (input.title !== undefined) {
        addIfChanged(`node:${input.id}:title`, baseNode.title, latestNode.title);
      }
      if (input.descriptionMarkdown !== undefined) {
        addIfChanged(
          `node:${input.id}:descriptionMarkdown`,
          baseNode.descriptionMarkdown,
          latestNode.descriptionMarkdown,
        );
      }
      if (input.position !== undefined) {
        addIfChanged(`node:${input.id}:position`, baseNode.position, latestNode.position);
      }
      if (input.items !== undefined) {
        const baseItems = new Map(baseNode.items.map((item) => [item.id, item]));
        const latestItems = new Map(latestNode.items.map((item) => [item.id, item]));
        addIfChanged(
          `node:${input.id}:menuItemOrder`,
          baseNode.items.map((item) => item.id),
          latestNode.items.map((item) => item.id),
        );
        const inputIds = new Set(input.items.map((item) => item.id));
        for (const itemInput of input.items) {
          const baseItem = baseItems.get(itemInput.id);
          const latestItem = latestItems.get(itemInput.id);
          if (Boolean(baseItem) !== Boolean(latestItem)) {
            conflicts.add(`menuItem:${itemInput.id}`);
            continue;
          }
          addIfChanged(`menuItem:${itemInput.id}:title`, baseItem?.title, latestItem?.title);
          addIfChanged(
            `menuItem:${itemInput.id}:descriptionMarkdown`,
            baseItem?.descriptionMarkdown,
            latestItem?.descriptionMarkdown,
          );
          addIfChanged(
            `menuItem:${itemInput.id}:parentItemId`,
            baseItem?.parentItemId,
            latestItem?.parentItemId,
          );
        }
        for (const [itemId, baseItem] of baseItems) {
          if (inputIds.has(itemId)) continue;
          addIfChanged(`menuItem:${itemId}`, baseItem, latestItems.get(itemId));
        }
      }
    }

    for (const edgeInput of entry.patch.edges ?? []) {
      const baseEdge = baseEdges.get(edgeInput.id);
      const latestEdge = latestEdges.get(edgeInput.id);
      if (Boolean(baseEdge) !== Boolean(latestEdge)) {
        conflicts.add(`edge:${edgeInput.id}`);
        continue;
      }
      for (const field of ['source', 'target', 'relation'] as const) {
        addIfChanged(`edge:${edgeInput.id}:${field}`, baseEdge?.[field], latestEdge?.[field]);
      }
      addIfChanged(
        `edge:${edgeInput.id}:sourceFeatureId`,
        baseEdge?.sourceFeatureId,
        latestEdge?.sourceFeatureId,
      );
      addIfChanged(
        `edge:${edgeInput.id}:sourceMenuItemId`,
        baseEdge?.sourceMenuItemId,
        latestEdge?.sourceMenuItemId,
      );
      addIfChanged(
        `edge:${edgeInput.id}:presentation`,
        baseEdge?.presentation ?? 'page',
        latestEdge?.presentation ?? 'page',
      );
      if (edgeInput.label !== undefined) {
        addIfChanged(`edge:${edgeInput.id}:label`, baseEdge?.label, latestEdge?.label);
      }
    }

    for (const resourceInput of entry.patch.implementationResources ?? []) {
      const baseResource = baseResources.get(resourceInput.id);
      const latestResource = latestResources.get(resourceInput.id);
      if (Boolean(baseResource) !== Boolean(latestResource)) {
        conflicts.add(`resource:${resourceInput.id}`);
        continue;
      }
      addIfChanged(
        `resource:${resourceInput.id}:title`,
        baseResource?.title,
        latestResource?.title,
      );
      if (resourceInput.descriptionMarkdown !== undefined) {
        addIfChanged(
          `resource:${resourceInput.id}:descriptionMarkdown`,
          baseResource?.descriptionMarkdown,
          latestResource?.descriptionMarkdown,
        );
      }
      if (resourceInput.contract !== undefined) {
        addIfChanged(
          `resource:${resourceInput.id}:contract`,
          baseResource?.contract,
          latestResource?.contract,
        );
      }
    }
  }
  return [...conflicts];
}

export function rebaseApplicationMapPlan(
  session: ApplicationMapPlanSession,
  latestState: ApplicationMapState,
  now = Date.now(),
): ApplicationMapPlanSession {
  const currentSession = normalizeApplicationMapPlanSession(session);
  if (latestState.revision === currentSession.baseRevision) return currentSession;
  const conflicts = collectPlanRebaseConflicts(currentSession, latestState.draft);
  const timestamp = new Date(now).toISOString();
  if (conflicts.length > 0) {
    return {
      ...currentSession,
      status: 'conflicted',
      conflicts,
      updatedAt: timestamp,
      expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
    };
  }
  let rebased = beginApplicationMapPlan({
    planId: currentSession.planId,
    state: latestState,
    mode: currentSession.mode,
    scope: currentSession.scope,
    requirementsSummary: currentSession.requirementsSummary,
    now,
  });
  const seededProposal = clone(latestState.draft);
  const baseNodeIds = new Set(currentSession.baseGraph.nodes.map((node) => node.id));
  const seededNodeIds = new Set(seededProposal.nodes.map((node) => node.id));
  for (const node of currentSession.proposal.nodes) {
    if (!baseNodeIds.has(node.id) && !seededNodeIds.has(node.id)) {
      seededProposal.nodes.push(clone(node));
      seededNodeIds.add(node.id);
    }
  }
  const baseResourceIds = new Set(
    currentSession.baseGraph.implementationResources.map((resource) => resource.id),
  );
  const seededResourceIds = new Set(
    seededProposal.implementationResources.map((resource) => resource.id),
  );
  for (const resource of currentSession.proposal.implementationResources) {
    if (!baseResourceIds.has(resource.id) && !seededResourceIds.has(resource.id)) {
      seededProposal.implementationResources.push(clone(resource));
      seededResourceIds.add(resource.id);
    }
  }
  const baseEdgeIds = new Set(currentSession.baseGraph.edges.map((edge) => edge.id));
  const seededEdgeIds = new Set(seededProposal.edges.map((edge) => edge.id));
  for (const edge of currentSession.proposal.edges) {
    if (!baseEdgeIds.has(edge.id) && !seededEdgeIds.has(edge.id)) {
      seededProposal.edges.push(clone(edge));
      seededEdgeIds.add(edge.id);
    }
  }
  rebased.proposal = seededProposal;
  const latestEditableNodeIds = new Set(
    seededProposal.nodes.filter(isPlanEditableNode).map((node) => node.id),
  );
  const preservedOrder = currentSession.nodeOrder.filter((nodeId) =>
    latestEditableNodeIds.has(nodeId),
  );
  if (preservedOrder.length > 0) {
    rebased.nodeOrder = preservedOrder;
    rebased.activeNodeId = preservedOrder[0];
    rebased.nodeStates = Object.fromEntries(
      preservedOrder.map((nodeId, index) => [
        nodeId,
        {
          status: index === 0 ? ('generating' as const) : ('waiting' as const),
          attempt: index === 0 ? 1 : 0,
          updatedAt: timestamp,
        },
      ]),
    );
  }
  for (const entry of currentSession.patchLog) {
    if (rebased.status === 'paused') rebased = controlApplicationMapPlan(rebased, 'resume', now);
    rebased = applyApplicationMapPlanPatch(
      rebased,
      {
        ...entry.patch,
        expectedProposalRevision: rebased.proposalRevision,
      },
      now,
    );
  }
  return {
    ...rebased,
    createdAt: currentSession.createdAt,
    updatedAt: timestamp,
    expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
  };
}

export function markApplicationMapPlanStaged(
  session: ApplicationMapPlanSession,
  stageId?: string,
  now = Date.now(),
): ApplicationMapPlanSession {
  return {
    ...clone(session),
    status: 'staged',
    ...(stageId ? { stageId: assertNonBlank(stageId, 'stageId') } : {}),
    updatedAt: new Date(now).toISOString(),
  };
}
