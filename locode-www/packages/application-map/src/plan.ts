import type {
  ApplicationMapApiContract,
  ApplicationMapEdge,
  ApplicationMapFeaturePoint,
  ApplicationMapGraph,
  ApplicationMapImplementationResource,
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
  title?: string | undefined;
  descriptionMarkdown?: string | undefined;
  pageType?: string | undefined;
  position?: ApplicationMapPoint | undefined;
  features?: ApplicationMapPlanFeatureInput[] | undefined;
}

export interface ApplicationMapPlanEdgeInput {
  id: string;
  source: string;
  target: string;
  relation: ApplicationMapEdge['relation'];
  sourceFeatureId?: string | undefined;
  label?: string | undefined;
  presentation?: ApplicationMapEdge['presentation'];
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
  node: ApplicationMapPlanSurfaceInput;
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
  nodeStates: Record<string, ApplicationMapPlanNodeProgress>;
  patchLog: ApplicationMapPlanPatchLogEntry[];
  conflicts: string[];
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
  return {
    ...(rootNodeIds.length > 0 ? { rootNodeIds } : {}),
    ...(featureIds.length > 0 ? { featureIds } : {}),
  };
}

function createInitialNodeStates(
  graph: ApplicationMapGraph,
  now: string,
  mode: ApplicationMapPlanMode,
  scope: ApplicationMapPlanScope,
) {
  const allowed =
    mode === 'continue' && (scope.rootNodeIds?.length ?? 0) > 0
      ? collectContinuationNodeIds(graph, scope.rootNodeIds!)
      : undefined;
  return Object.fromEntries(
    graph.nodes
      .filter((node) => node.kind === 'surface' && (!allowed || allowed.has(node.id)))
      .map((node) => [node.id, { status: 'waiting', attempt: 0, updatedAt: now }] as const),
  );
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
    nodeStates: createInitialNodeStates(proposal, timestamp, input.mode, scope),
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
    surfaceKind: 'page',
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
      ...(input.label !== undefined ? { label: input.label } : {}),
      ...(input.presentation && input.presentation !== 'page'
        ? { presentation: input.presentation }
        : {}),
      syncStatus: previous?.syncStatus ?? 'planned',
    };
    if (!input.sourceFeatureId) delete next.sourceFeatureId;
    if (!input.presentation || input.presentation === 'page') delete next.presentation;
    if (index === undefined) {
      indexById.set(next.id, graph.edges.length);
      graph.edges.push(next);
    } else graph.edges[index] = next;
  }
}

export function applyApplicationMapPlanPatch(
  session: ApplicationMapPlanSession,
  patch: ApplicationMapPlanPatch,
  now = Date.now(),
): ApplicationMapPlanSession {
  assertSafePlanningPayload(patch);
  if (Date.parse(session.expiresAt) <= now) throw new Error('Application map plan has expired');
  if (session.patchLog.some((entry) => entry.patchId === patch.patchId)) return clone(session);
  if (session.status !== 'active') throw new Error(`Application map plan is ${session.status}`);
  if (patch.expectedProposalRevision !== session.proposalRevision) {
    throw new Error(
      `Proposal revision is stale: expected ${patch.expectedProposalRevision}, current ${session.proposalRevision}`,
    );
  }
  assertNonBlank(patch.patchId, 'patchId');
  assertPatchInScope(session, patch);
  const proposal = clone(session.proposal);
  const surface = applySurfaceInput(proposal, patch.node);
  const nodeIndex = proposal.nodes.findIndex((node) => node.id === surface.id);
  if (nodeIndex < 0) proposal.nodes.push(surface);
  else proposal.nodes[nodeIndex] = surface;
  applyResourceInputs(proposal, patch.implementationResources);
  applyEdgeInputs(proposal, patch.edges);
  const timestamp = new Date(now).toISOString();
  const proposalRevision = session.proposalRevision + 1;
  const status = patch.nodeStatus ?? 'completed';
  return {
    ...clone(session),
    proposal,
    proposalRevision,
    nodeStates: {
      ...session.nodeStates,
      [surface.id]: {
        status,
        attempt:
          (session.nodeStates[surface.id]?.attempt ?? 0) +
          (status === 'generating'
            ? 1
            : session.nodeStates[surface.id]?.status === 'generating'
              ? 0
              : 1),
        ...(status === 'failed' && patch.error ? { error: patch.error } : {}),
        updatedAt: timestamp,
      },
    },
    patchLog: [
      ...session.patchLog,
      {
        patchId: patch.patchId,
        proposalRevision,
        nodeId: surface.id,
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
  if (session.status === 'discarded' || session.status === 'staged') return clone(session);
  if (action === 'resume' && session.status === 'conflicted') {
    throw new Error('Resolve plan conflicts before resuming');
  }
  const timestamp = new Date(now).toISOString();
  return {
    ...clone(session),
    status: action === 'discard' ? 'discarded' : action === 'pause' ? 'paused' : 'active',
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
    } else if (baseNode?.kind === 'surface' && latestNode?.kind === 'surface') {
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
      if (input.pageType !== undefined) {
        addIfChanged(`node:${input.id}:pageType`, baseNode.pageType, latestNode.pageType);
      }
      if (input.position !== undefined) {
        addIfChanged(`node:${input.id}:position`, baseNode.position, latestNode.position);
      }
      if (input.features !== undefined) {
        const baseFeatures = new Map(baseNode.features.map((item) => [item.id, item]));
        const latestFeatures = new Map(latestNode.features.map((item) => [item.id, item]));
        addIfChanged(
          `node:${input.id}:featureOrder`,
          baseNode.features.map((item) => item.id),
          latestNode.features.map((item) => item.id),
        );
        const inputIds = new Set(input.features.map((item) => item.id));
        for (const featureInput of input.features) {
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
  if (latestState.revision === session.baseRevision) return clone(session);
  const conflicts = collectPlanRebaseConflicts(session, latestState.draft);
  const timestamp = new Date(now).toISOString();
  if (conflicts.length > 0) {
    return {
      ...clone(session),
      status: 'conflicted',
      conflicts,
      updatedAt: timestamp,
      expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
    };
  }
  let rebased = beginApplicationMapPlan({
    planId: session.planId,
    state: latestState,
    mode: session.mode,
    scope: session.scope,
    requirementsSummary: session.requirementsSummary,
    now,
  });
  for (const entry of session.patchLog) {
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
    createdAt: session.createdAt,
    updatedAt: timestamp,
    expiresAt: new Date(now + PLAN_TTL_MS).toISOString(),
  };
}

export function markApplicationMapPlanStaged(
  session: ApplicationMapPlanSession,
  now = Date.now(),
): ApplicationMapPlanSession {
  return {
    ...clone(session),
    status: 'staged',
    updatedAt: new Date(now).toISOString(),
  };
}
