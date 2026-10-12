import {
  businessProgressToBatch,
  verifyBatchTargets,
  type BatchProgress,
  type BusinessProgressIdentity,
  type BusinessProgressTarget,
  type WorkspaceAdapter,
} from '@local/claude-code-agent-core/browser';
import type { LocodeArtifactService } from './artifactService.js';
import { artifactDiffDigest } from './artifactDiff.js';
import type {
  LocodeBusinessPlanBaseline,
  LocodeBusinessProgressService,
} from './businessProgressService.js';
import { parseDatabaseVerificationTarget } from './databaseVerification.js';
import { createLocodeArtifactRuntimeTools } from './runtimeTools.js';
import { isRecord } from './utils.js';

export interface LocodeBusinessProgressReviewInput extends LocodeBusinessPlanBaseline {
  targetPaths: string[];
}

export type LocodeBusinessProgressReviewedTarget =
  | {
      kind: 'artifact';
      path: string;
      fileId: string;
      fileType: 'md' | 'api' | 'page' | 'mobile' | 'flow' | 'ontology';
      generation: string;
      nodeRevision: string;
      contentRevision: string;
      digest: string;
    }
  | {
      kind: 'database';
      path: string;
      resourceId: string;
      tableId: string;
      layer: 'draft' | 'metadata' | 'physical';
      generation: string;
      digest: string;
    };

export interface LocodeBusinessProgressVerifyInput extends LocodeBusinessProgressReviewInput {
  reviewedTargets: LocodeBusinessProgressReviewedTarget[];
}

export interface LocodeBusinessProgressReviewResult {
  planDocId: string;
  identity: BusinessProgressIdentity;
  digest: string;
  requestedTargetPaths: string[];
  closurePaths: string[];
  reviewedTargets: LocodeBusinessProgressReviewedTarget[];
  targetReviews: Array<{
    path: string;
    checks: BusinessProgressTarget['checks'];
    dependencies?: string[];
  }>;
  persisted: false;
  observation: 'saved-static-review';
  freshAcceptanceVerified: false;
}

export interface LocodeBusinessProgressVerificationManifest {
  applicationId: string;
  generation: string;
  nodes: Record<string, unknown>[];
}

export interface LocodeBusinessProgressVerificationOptions {
  applicationId: string;
  plans: LocodeBusinessProgressService;
  artifacts: LocodeArtifactService;
  readManifest(): Promise<LocodeBusinessProgressVerificationManifest>;
}

interface NativeSnapshot {
  baseline: LocodeBusinessProgressReviewedTarget;
  actual: unknown;
}

const baselineKeys = [
  'planDocId',
  'expectedGeneration',
  'expectedNodeRevision',
  'expectedContentRevision',
  'expectedDigest',
  'targetPaths',
];
const fileTypes = ['md', 'api', 'page', 'mobile', 'flow', 'ontology'] as const;
const workspaceRoot = '/workspace';

/** Native saved/static observations only. The existing artifact stage/commit owns plan writes. */
export class LocodeBusinessProgressVerificationService {
  constructor(private readonly options: LocodeBusinessProgressVerificationOptions) {}

  async review(
    input: LocodeBusinessProgressReviewInput,
    signal?: AbortSignal,
  ): Promise<LocodeBusinessProgressReviewResult> {
    assertInput(input, false);
    signal?.throwIfAborted();
    const record = await this.options.plans.readBoundRecord(input);
    const batch = businessProgressToBatch(record.progress);
    const closure = registeredClosure(batch, input.targetPaths);
    const snapshots = await this.capture(closure, input.expectedGeneration, signal);
    await this.assertUnchanged(closure, snapshots, input.expectedGeneration, signal);
    await this.options.plans.readBoundRecord(input);
    signal?.throwIfAborted();
    return {
      planDocId: input.planDocId,
      identity: record.snapshot.identity,
      digest: record.digest,
      requestedTargetPaths: [...input.targetPaths],
      closurePaths: closure.map((item) => item.path),
      reviewedTargets: snapshots.map((snapshot) => snapshot.baseline),
      targetReviews: closure.map((item) => ({
        path: item.path,
        checks: structuredClone(item.checks),
        ...(item.dependencies ? { dependencies: [...item.dependencies] } : {}),
      })),
      persisted: false,
      observation: 'saved-static-review' as const,
      freshAcceptanceVerified: false,
    };
  }

  async verify(input: LocodeBusinessProgressVerifyInput, signal?: AbortSignal) {
    assertInput(input, true);
    signal?.throwIfAborted();
    const record = await this.options.plans.readBoundRecord(input);
    const batch = businessProgressToBatch(record.progress);
    const closure = registeredClosure(batch, input.targetPaths);
    assertCompleteReview(closure, input.reviewedTargets);
    // A fresh complete native body can become intent only after the caller's reviewed
    // identity, versions and full-body digest match. The verifier reads another body.
    const snapshots = await this.capture(closure, input.expectedGeneration, signal);
    await assertSameReview(input.reviewedTargets, snapshots);
    const byPath = new Map(snapshots.map((snapshot) => [snapshot.baseline.path, snapshot]));
    const workspace = readonlyReviewWorkspace(byPath);
    const tools = createLocodeArtifactRuntimeTools(this.options.artifacts, {
      resolveArtifactReference: async (path) => {
        const snapshot = byPath.get(registeredPath(path, byPath));
        if (!snapshot || snapshot.baseline.kind !== 'artifact')
          throw new Error('A reviewed native artifact identity is required.');
        return {
          fileId: snapshot.baseline.fileId,
          expectedNodeRevision: snapshot.baseline.nodeRevision,
          expectedContentRevision: snapshot.baseline.contentRevision,
        };
      },
    });
    const priorHistory = new Map(
      closure.map((item) => [
        item.path,
        structuredClone(item.verification ?? item.lastSuccessfulVerification),
      ]),
    );
    for (const item of closure) {
      const capabilityUnavailable = item.status === 'blocked' && item.verification?.unavailable;
      delete item.verification;
      // A fresh explicit review already binds this read to the current native identity.
      // Keep the old receipt outside this sweep so the core's normal identity-change
      // guard cannot revoke that review; restore it as history after genuine readback.
      delete item.lastSuccessfulVerification;
      delete item.verificationRetry;
      delete item.expected;
      // This explicit verification request reviews registered predicates; a genuine
      // blocker/concern is retained, and the public input cannot set reviewed/proof.
      item.reviewed = true;
      if (capabilityUnavailable) {
        item.status = 'in_progress';
        delete item.blocker;
      }
      if (item.status !== 'blocked') item.status = 'in_progress';
    }
    batch.settled = false;
    delete batch.verificationRetryAt;
    await verifyBatchTargets(
      batch,
      tools,
      {
        workspace,
        currentDirectory: workspaceRoot,
        abortSignal: signal ?? new AbortController().signal,
      },
      { requestedPaths: closure.map((item) => item.path), pathsFromWorkspaceRoot: true },
    );
    // The first native source read may introduce requirement predicates. Its complete
    // reference closure must still match what was registered and explicitly reviewed.
    const freshClosure = registeredClosure(batch, input.targetPaths);
    assertCompleteReview(freshClosure, input.reviewedTargets);
    for (const item of closure) {
      const historical = priorHistory.get(item.path);
      if (historical) item.lastSuccessfulVerification = structuredClone(historical);
    }
    for (const path of requireSelectedRequirementCoverage(batch, input.targetPaths)) {
      const item = batch.items.find((candidate) => candidate.path === path)!;
      const historical = priorHistory.get(path);
      if (historical) item.lastSuccessfulVerification = structuredClone(historical);
      else delete item.lastSuccessfulVerification;
    }
    // Fence the whole closure, rather than just each file at its individual read time.
    await this.assertUnchanged(closure, snapshots, input.expectedGeneration, signal);
    signal?.throwIfAborted();
    const stage = await this.options.plans.stageFromBatch(input, batch, undefined, signal);
    return {
      ...stage,
      requestedTargetPaths: [...input.targetPaths],
      closurePaths: closure.map((item) => item.path),
      reviewedTargets: snapshots.map((snapshot) => snapshot.baseline),
      observation: 'saved-static-verification' as const,
      freshAcceptanceVerified: false,
      commitProtection: 'plan-only-cas' as const,
      limits: [
        'Observations are bound to the reviewed saved content at checkedAt; no runtime or publication operation ran.',
        'Artifact commit protects the plan baseline, not an atomic multi-target read set. Later acceptance independently rereads requirements, dependencies and targets.',
      ],
    };
  }

  private async capture(
    closure: BatchProgress['items'],
    generation: string,
    signal?: AbortSignal,
  ): Promise<NativeSnapshot[]> {
    signal?.throwIfAborted();
    const before = await this.manifest(generation);
    const headers = closure.map((item) => nativeHeader(before, item.path));
    const identities = headers.map((header) =>
      header.kind === 'artifact'
        ? `artifact:${header.fileId}`
        : `database:${header.layer}:${header.resourceId}:${header.tableId}`,
    );
    if (new Set(identities).size !== identities.length)
      throw new Error('Registered verification paths must not alias the same native identity.');
    const snapshots: NativeSnapshot[] = [];
    for (const header of headers) {
      signal?.throwIfAborted();
      let actual: unknown;
      if (header.kind === 'database') {
        actual = await this.options.artifacts.readDatabaseVerification(
          { resourceId: header.resourceId, tableId: header.tableId, layer: header.layer },
          signal,
        );
      } else {
        const read = await this.options.artifacts.readFile({
          fileId: header.fileId,
          fileType: header.fileType,
        });
        if (read.ref.fileId !== header.fileId || read.ref.fileType !== header.fileType)
          throw new Error('Native review identity differs from the selected artifact.');
        actual = header.fileType === 'md' ? read.source : read.content;
        if (actual === undefined || (header.fileType === 'md' && typeof actual !== 'string'))
          throw new Error('Complete native review content is unavailable.');
      }
      signal?.throwIfAborted();
      snapshots.push({ baseline: { ...header, digest: await artifactDiffDigest(actual) }, actual });
    }
    const after = await this.manifest(generation);
    for (let index = 0; index < headers.length; index++)
      if (
        (await artifactDiffDigest(headers[index])) !==
        (await artifactDiffDigest(nativeHeader(after, closure[index]!.path)))
      )
        throw new Error('Native review identity or versions changed during the closure read.');
    return snapshots;
  }

  private async assertUnchanged(
    closure: BatchProgress['items'],
    snapshots: NativeSnapshot[],
    generation: string,
    signal?: AbortSignal,
  ) {
    await assertSameReview(
      snapshots.map((snapshot) => snapshot.baseline),
      await this.capture(closure, generation, signal),
    );
  }

  private async manifest(generation: string) {
    const manifest = await this.options.readManifest();
    if (manifest.applicationId !== this.options.applicationId || manifest.generation !== generation)
      throw new Error('Native review application or generation changed.');
    if (!Array.isArray(manifest.nodes) || !manifest.nodes.every(isRecord))
      throw new Error('A complete native Workspace V2 manifest is required.');
    return manifest;
  }
}

function registeredClosure(batch: BatchProgress, paths: string[]) {
  const byPath = new Map(batch.items.map((item) => [item.path, item]));
  if (!batch.requirements || !byPath.has(batch.requirements.source))
    throw new Error('A registered native requirements source is required before verification.');
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const result: BatchProgress['items'] = [];
  const visit = (path: string) => {
    const item = byPath.get(path);
    if (!item) throw new Error('Verification target or dependency is outside the registered plan.');
    if (visiting.has(path)) throw new Error('Invalid registered verification dependency cycle.');
    if (visited.has(path)) return;
    visiting.add(path);
    const checks = [
      ...item.checks,
      ...batch.requirements!.rows.flatMap((row) =>
        row.checks.filter((check) => check.target === path),
      ),
    ];
    for (const check of checks)
      if (check.equalsFrom && !item.dependencies?.includes(check.equalsFrom.target))
        throw new Error('Reference checks require an explicitly registered dependency.');
    for (const dependency of item.dependencies ?? []) visit(dependency);
    visiting.delete(path);
    visited.add(path);
    result.push(item);
    if (result.length > 100) throw new Error('Verification closure exceeds the 100-target budget.');
  };
  visit(batch.requirements.source);
  for (const path of paths) visit(path);
  return result;
}

function requireSelectedRequirementCoverage(batch: BatchProgress, selected: string[]) {
  const requirements = batch.requirements!;
  const source = batch.items.find((item) => item.path === requirements.source)!;
  const rows = new Set(requirements.rows.map((row) => row.id));
  const malformed =
    !!requirements.error ||
    !requirements.knownIds.length ||
    requirements.knownIds.some((id) => !rows.has(id));
  const changed: string[] = [];
  if (malformed && source.verification) {
    source.verification.valid = false;
    source.verification.checksPassed = false;
    source.verification.details.push(
      requirements.error ?? 'Complete registered requirement rows are unavailable.',
    );
    if (source.status !== 'blocked') source.status = 'in_progress';
    changed.push(source.path);
  }
  const incomplete =
    malformed ||
    source.status !== 'completed' ||
    !!source.concern ||
    !!source.blocker ||
    !source.verification?.saved ||
    !source.verification.valid ||
    !source.verification.checksPassed;
  for (const path of selected) {
    if (path === requirements.source) continue;
    const item = batch.items.find((candidate) => candidate.path === path)!;
    const assigned = requirements.rows.some((row) =>
      row.checks.some((check) => check.target === path),
    );
    if ((!incomplete && assigned) || !item.verification) continue;
    item.verification.checksPassed = false;
    item.verification.details.push(
      incomplete
        ? 'The complete registered requirements source is not currently verified; this target remains unverified.'
        : 'No registered requirement is assigned to this target; its business criteria remain unverified.',
    );
    if (item.status !== 'blocked') item.status = 'in_progress';
    changed.push(path);
  }
  return changed;
}

type NativeHeader =
  | Omit<Extract<LocodeBusinessProgressReviewedTarget, { kind: 'artifact' }>, 'digest'>
  | Omit<Extract<LocodeBusinessProgressReviewedTarget, { kind: 'database' }>, 'digest'>;

function nativeHeader(
  manifest: LocodeBusinessProgressVerificationManifest,
  path: string,
): NativeHeader {
  if (path.startsWith('locode-db://'))
    return {
      kind: 'database',
      path,
      ...parseDatabaseVerificationTarget(path),
      generation: manifest.generation,
    };
  const relative = relativePath(path);
  const nodes = new Map<string, Record<string, unknown>>();
  for (const node of manifest.nodes) {
    exactText(node.id);
    if (nodes.has(node.id)) throw new Error('Native manifest contains a duplicate node identity.');
    nodes.set(node.id, node);
  }
  const namePath = (node: Record<string, unknown>): string => {
    const names: string[] = [];
    const seen = new Set<string>();
    let current: Record<string, unknown> | undefined = node;
    while (current) {
      exactText(current.id);
      exactText(current.name);
      if (seen.has(current.id)) throw new Error('Native manifest directory cycle.');
      seen.add(current.id);
      if (/[\\/]/.test(current.name) || ['.', '..'].includes(current.name))
        throw new Error('Native manifest name is not a canonical path segment.');
      names.unshift(
        current === node
          ? current.fileType === 'md'
            ? `${current.name}.md`
            : `${current.name}.${String(current.fileType)}.json`
          : current.name,
      );
      // Native snapshot root nodes use an absent or null parentId.
      if (current.parentId === null || !Object.hasOwn(current, 'parentId')) break;
      if (typeof current.parentId !== 'string' || !nodes.has(current.parentId))
        throw new Error('Native manifest parent identity is unavailable.');
      current = nodes.get(current.parentId);
      if (current?.type !== 'directory')
        throw new Error('Native manifest parent is not a directory.');
    }
    return names.join('/');
  };
  const matches = manifest.nodes.filter(
    (node) => node.type === 'file' && namePath(node) === relative,
  );
  if (matches.length !== 1) throw new Error('A unique exact native artifact path is required.');
  const node = matches[0]!;
  if (!fileTypes.includes(node.fileType as (typeof fileTypes)[number]))
    throw new Error('No saved/static verifier is available for this artifact type.');
  exactText(node.remoteId);
  if (
    manifest.nodes.filter(
      (candidate) => candidate.type === 'file' && candidate.remoteId === node.remoteId,
    ).length !== 1
  )
    throw new Error('Native manifest contains a duplicate remote artifact identity.');
  canonicalVersion(node.nodeRevision);
  canonicalVersion(node.contentRevision);
  return {
    kind: 'artifact',
    path,
    fileId: node.remoteId,
    fileType: node.fileType as Extract<
      LocodeBusinessProgressReviewedTarget,
      { kind: 'artifact' }
    >['fileType'],
    generation: manifest.generation,
    nodeRevision: node.nodeRevision,
    contentRevision: node.contentRevision,
  };
}

function assertInput(
  value: unknown,
  verify: boolean,
): asserts value is LocodeBusinessProgressVerifyInput {
  if (!isRecord(value)) throw new Error('Verification input must be an object.');
  allowed(value, verify ? [...baselineKeys, 'reviewedTargets'] : baselineKeys);
  exactText(value.planDocId);
  for (const key of ['expectedGeneration', 'expectedNodeRevision', 'expectedContentRevision'])
    canonicalVersion(value[key]);
  digest(value.expectedDigest);
  if (
    !Array.isArray(value.targetPaths) ||
    value.targetPaths.length < 1 ||
    value.targetPaths.length > 3
  )
    throw new Error('Select one to three registered verification targets.');
  for (const path of value.targetPaths) exactText(path);
  if (new Set(value.targetPaths).size !== value.targetPaths.length)
    throw new Error('Verification targets must be unique.');
  if (verify) {
    if (
      !Array.isArray(value.reviewedTargets) ||
      !value.reviewedTargets.length ||
      value.reviewedTargets.length > 100
    )
      throw new Error('A complete reviewed target closure is required.');
    for (const target of value.reviewedTargets) {
      if (!isRecord(target)) throw new Error('Reviewed target must be an object.');
      allowed(
        target,
        target.kind === 'artifact'
          ? [
              'kind',
              'path',
              'fileId',
              'fileType',
              'generation',
              'nodeRevision',
              'contentRevision',
              'digest',
            ]
          : ['kind', 'path', 'resourceId', 'tableId', 'layer', 'generation', 'digest'],
      );
      exactText(target.path);
      canonicalVersion(target.generation);
      digest(target.digest);
      if (target.kind === 'artifact') {
        exactText(target.fileId);
        if (!fileTypes.includes(target.fileType as (typeof fileTypes)[number]))
          throw new Error('Unsupported reviewed artifact type.');
        canonicalVersion(target.nodeRevision);
        canonicalVersion(target.contentRevision);
      } else if (target.kind === 'database') {
        const parsed = parseDatabaseVerificationTarget(target.path);
        if (
          parsed.resourceId !== target.resourceId ||
          parsed.tableId !== target.tableId ||
          parsed.layer !== target.layer
        )
          throw new Error('Reviewed database identity differs from its canonical target.');
      } else throw new Error('Unsupported reviewed target kind.');
    }
  }
}

function assertCompleteReview(
  closure: BatchProgress['items'],
  reviewed: LocodeBusinessProgressReviewedTarget[],
) {
  const paths = new Set(reviewed.map((target) => target.path));
  if (
    paths.size !== reviewed.length ||
    paths.size !== closure.length ||
    closure.some((item) => !paths.has(item.path))
  )
    throw new Error(
      'Review must include exactly the registered requirements/dependency/target closure.',
    );
}

async function assertSameReview(
  reviewed: LocodeBusinessProgressReviewedTarget[],
  actual: NativeSnapshot[],
) {
  const byPath = new Map(reviewed.map((target) => [target.path, target]));
  for (const snapshot of actual)
    if (
      (await artifactDiffDigest(byPath.get(snapshot.baseline.path))) !==
      (await artifactDiffDigest(snapshot.baseline))
    )
      throw new Error(
        'Reviewed native identity, versions or complete content changed; read and review again.',
      );
}

function readonlyReviewWorkspace(snapshots: Map<string, NativeSnapshot>): WorkspaceAdapter {
  const read = (path: string) => {
    const snapshot = snapshots.get(registeredPath(path, snapshots));
    if (!snapshot || snapshot.baseline.kind !== 'artifact')
      throw new Error('No reviewed artifact intent exists at this path.');
    return {
      exists: true,
      content:
        typeof snapshot.actual === 'string' ? snapshot.actual : JSON.stringify(snapshot.actual),
      encoding: 'utf8' as const,
      lineEndings: 'LF' as const,
      version: snapshot.baseline.contentRevision,
    };
  };
  const unavailable = async (): Promise<never> => {
    throw new Error('Native review workspace is read-only and scoped to the reviewed closure.');
  };
  return {
    cwd: () => workspaceRoot,
    resolvePath: async (path) =>
      path.startsWith('locode-db://') ? path : `${workspaceRoot}/${relativePath(path)}`,
    readTextWithMetadata: async (path) => read(path),
    stat: async (path) => ({
      exists: true,
      isFile: true,
      isDirectory: false,
      size: read(path).content.length,
      version: read(path).version,
    }),
    readTextRange: unavailable,
    writeTextAtomic: unavailable,
    listDir: unavailable,
    glob: unavailable,
    grep: unavailable,
  };
}

function registeredPath(path: string, snapshots: Map<string, NativeSnapshot>) {
  const relative = relativePath(path);
  const matches = [...snapshots.keys()].filter(
    (candidate) => !candidate.startsWith('locode-db://') && relativePath(candidate) === relative,
  );
  if (matches.length !== 1) throw new Error('A unique reviewed native workspace path is required.');
  return matches[0]!;
}

function relativePath(path: string): string {
  exactText(path);
  const relative = path.startsWith(`${workspaceRoot}/`)
    ? path.slice(workspaceRoot.length + 1)
    : path.startsWith('/')
      ? path.slice(1)
      : path;
  if (
    relative.startsWith('/') ||
    relative.includes('\\') ||
    relative.split('/').some((part) => !part || part === '.' || part === '..')
  )
    throw new Error('Verification requires a canonical registered workspace path.');
  return relative;
}

function allowed(value: Record<string, unknown>, keys: string[]) {
  if (Object.keys(value).some((key) => !keys.includes(key)))
    throw new Error(
      'Verification accepts reviewed baselines only; proof, identity claims and replacement content are forbidden.',
    );
}
function exactText(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !value || value.trim() !== value)
    throw new Error('Exact nonempty verification identity is required.');
}
function canonicalVersion(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^(0|[1-9]\d*)$/.test(value))
    throw new Error('Canonical native verification versions are required.');
}
function digest(value: unknown): asserts value is string {
  if (typeof value !== 'string' || !/^[a-f0-9]{64}$/.test(value))
    throw new Error('A SHA-256 reviewed content digest is required.');
}
