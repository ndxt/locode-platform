import type { BatchCheck, BatchProgress } from '../../runtime/batchProgress.js';
import { batchSummary, sameBatchCheck } from '../../runtime/batchProgress.js';
import { listBatchCheckpoints, type BatchListQuery } from '../../runtime/batchContext.js';
import { reconcileBatchDependencies } from '../../runtime/batchDependencies.js';
import { validBatchReference } from '../../runtime/batchValues.js';
import { canonical, fingerprint } from '../../runtime/batchValues.js';
import {
  allocateDatabasePlanningTargets,
  type DatabasePlanningAllocationInput,
} from '../../runtime/batchDatabaseAllocation.js';
import {
  assertRequirements,
  reconcileRequirementVersions,
} from '../../runtime/batchRequirements.js';
import type { RuntimeTool } from '../types.js';
import { toolError, toolResult } from '../types.js';

const checkSchema = {
  type: 'object',
  properties: {
    pointer: { type: 'string', pattern: '^(/.*)?$' },
    equals: {},
    contains: { type: 'string', minLength: 1 },
    equalsFrom: {
      type: 'object',
      description:
        'Compare with a fresh upstream read. Declare target in dependencies. source=identity selects backend identity fields; default actual selects document fields.',
      properties: {
        target: { type: 'string', minLength: 1 },
        pointer: { type: 'string', pattern: '^(/.*)?$' },
        source: { type: 'string', enum: ['actual', 'identity'] },
      },
      required: ['target', 'pointer'],
      additionalProperties: false,
    },
  },
  required: ['pointer'],
  oneOf: [
    {
      required: ['equalsFrom'],
      not: { anyOf: [{ required: ['equals'] }, { required: ['contains'] }] },
    },
    {
      anyOf: [{ required: ['equals'] }, { required: ['contains'] }],
      not: { required: ['equalsFrom'] },
    },
  ],
  additionalProperties: false,
};

export function createTodoWriteTool(): RuntimeTool {
  return {
    name: 'TodoWrite',
    description:
      'Updates todos and durable batch progress. Register every target path for the agreed task scope; adding a phase with another batch id preserves all earlier targets and evidence. dependencies appends registered upstream paths; changed or unavailable upstream evidence reopens affected targets for fresh review. Process 1-3 targets through read, edit, validate, save and verification. Use updates with status=in_progress before work and verify after saving. Completion is assigned only by runtime readback; todos marked completed are not evidence. checks appends JSON-pointer constraints. To correct a mistaken predicate, inspect the target and actual structure, then use reviseChecks with exact previous/replacement checks and an evidence-based reason. Revisions retain an audit trail and never reset frozen content or waive readback. concern records semantic ambiguity without stopping other work; resolveConcern requires the exact previous concern and a user decision or authoritative evidence citation, retains an audit and requires fresh review/verification. blocked requires a precise external blocker. Targets without a host verifier remain explicitly unverified; do not invent pseudo-paths or drop them to claim completion. allocateDatabase is a root-only correction of exactly one unsaved .db.json plan plus three same-resource pending layer URIs into three host-confirmed native DB identities; it preserves obligations and audit, rejects ambiguous checks or source references, and never marks work complete. It does not create or publish a database.',
    effects: { workspace: 'none', external: 'read' },
    inputSchema: {
      type: 'object',
      properties: {
        allocateDatabase: {
          type: 'object',
          description:
            'After genuine native DB creation/publication, resolve one pure planning .db.json item and locode-db://{draft,metadata,physical}/<resource>/pending. Host reads confirm the real draft/metadata IDs and tableName. Compatible already registered native layers retain their frozen intent and history. Ledger fingerprint CAS prevents stale or concurrent replacement. Affected layers require fresh verification; no saved content becomes expected. This is not a general rename/drop operation.',
          properties: {
            workspaceTarget: {
              type: 'string',
              minLength: 1,
              description:
                'Exact already registered unsaved .db.json aggregate path for this one table; never a locode-db URI. If no such item exists, this correction is inapplicable: inspect the ledger instead of inventing a file or repeating the invalid request.',
            },
            resourceId: { type: 'string', minLength: 1 },
            draftTableId: { type: 'string', minLength: 1 },
            metadataTableId: { type: 'string', minLength: 1 },
            tableName: { type: 'string', minLength: 1 },
            reason: { type: 'string', minLength: 1, maxLength: 1000 },
          },
          required: [
            'workspaceTarget',
            'resourceId',
            'draftTableId',
            'metadataTableId',
            'tableName',
            'reason',
          ],
          additionalProperties: false,
        },
        checkpoint: {
          type: 'object',
          description:
            'Stop this run at the agreed batch boundary. Retains all targets, checks and unknown writes; does not claim task completion. Queued tools are not executed. Only a new user send resumes work.',
          properties: { reason: { type: 'string', minLength: 1, maxLength: 1000 } },
          required: ['reason'],
          additionalProperties: false,
        },
        list: {
          type: 'object',
          description:
            'Page registered targets, phase scopes or source requirements. Target filters combine; use inspect for full evidence.',
          properties: {
            kind: { type: 'string', enum: ['targets', 'scopes', 'requirements'] },
            offset: { type: 'integer', minimum: 0, default: 0 },
            limit: { type: 'integer', minimum: 1, maximum: 100, default: 25 },
            scopeId: { type: 'string', minLength: 1 },
            status: {
              type: 'string',
              enum: ['pending', 'in_progress', 'completed', 'blocked', 'needs_decision'],
            },
          },
          required: ['kind'],
          additionalProperties: false,
        },
        inspect: {
          type: 'string',
          minLength: 1,
          description:
            'Read one registered target checkpoint, including its frozen intended content, to repair a readback mismatch after compaction.',
        },
        todos: {
          type: 'array',
          items: {
            type: 'object',
            properties: { content: { type: 'string' }, status: { type: 'string' } },
            required: ['content', 'status'],
          },
        },
        batch: {
          type: 'object',
          properties: {
            id: { type: 'string', minLength: 1 },
            objective: { type: 'string', minLength: 1 },
            requirementSource: {
              type: 'string',
              minLength: 1,
              description:
                'Registered authoritative source path. A Markdown plan uses stable ### task IDs, completion statements and optional stable Acceptance criteria. Machine checks are registered in requirementAllocations in this local ledger, not in a JSON block in the plan. Object sources may provide a requirements array. Unallocated or missing requirements remain unresolved.',
            },
            requirementIds: {
              type: 'array',
              minItems: 1,
              uniqueItems: true,
              items: { type: 'string', minLength: 1 },
              description:
                'Explicit selected criterion IDs for the agreed plan scope. Omit to cover the whole source.',
            },
            requirementAllocations: {
              type: 'array',
              maxItems: 1000,
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', minLength: 1 },
                  checks: {
                    type: 'array',
                    maxItems: 100,
                    items: {
                      ...checkSchema,
                      properties: {
                        ...checkSchema.properties,
                        target: { type: 'string', minLength: 1 },
                      },
                      required: ['target', 'pointer'],
                    },
                  },
                },
                required: ['id', 'checks'],
                additionalProperties: false,
              },
            },
            targets: {
              type: 'array',
              minItems: 1,
              maxItems: 1000,
              uniqueItems: true,
              items: { type: 'string', minLength: 1 },
            },
          },
          required: ['id', 'objective', 'targets'],
          additionalProperties: false,
        },
        updates: {
          type: 'array',
          maxItems: 3,
          items: {
            type: 'object',
            properties: {
              path: { type: 'string', minLength: 1 },
              dependencies: {
                type: 'array',
                uniqueItems: true,
                maxItems: 1000,
                items: { type: 'string', minLength: 1 },
              },
              status: { type: 'string', enum: ['in_progress', 'verify', 'blocked'] },
              reason: { type: 'string', minLength: 1 },
              concern: { type: 'string', minLength: 1 },
              resolveConcern: {
                type: 'object',
                properties: {
                  previous: { type: 'string', minLength: 1 },
                  resolution: { type: 'string', minLength: 1 },
                },
                required: ['previous', 'resolution'],
                additionalProperties: false,
              },
              checks: { type: 'array', items: checkSchema },
              reviseChecks: {
                type: 'array',
                minItems: 1,
                items: {
                  type: 'object',
                  properties: { previous: checkSchema, replacement: checkSchema },
                  required: ['previous', 'replacement'],
                  additionalProperties: false,
                },
              },
            },
            required: ['path'],
            additionalProperties: false,
          },
        },
      },
      oneOf: [
        { required: ['allocateDatabase'], maxProperties: 1 },
        { required: ['inspect'], maxProperties: 1 },
        { required: ['list'], maxProperties: 1 },
        {
          anyOf: [
            { required: ['todos'] },
            { required: ['batch'] },
            { required: ['updates'] },
            { required: ['checkpoint'] },
          ],
          not: {
            anyOf: [
              { required: ['inspect'] },
              { required: ['list'] },
              { required: ['allocateDatabase'] },
            ],
          },
        },
      ],
      additionalProperties: false,
    },
    // RuntimeTool requires an async generator; this tool only returns a final result.
    // eslint-disable-next-line require-yield
    async *execute(input, context) {
      const parsed = input as {
        allocateDatabase?: DatabasePlanningAllocationInput;
        checkpoint?: { reason: string };
        list?: BatchListQuery;
        inspect?: string;
        todos?: Array<{ content: string; status: string }>;
        batch?: {
          id: string;
          objective: string;
          targets: string[];
          requirementSource?: string;
          requirementIds?: string[];
          requirementAllocations?: Array<{
            id: string;
            checks: Array<BatchCheck & { target: string }>;
          }>;
        };
        updates?: Array<{
          path: string;
          dependencies?: string[];
          status?: 'in_progress' | 'verify' | 'blocked';
          reason?: string;
          concern?: string;
          resolveConcern?: { previous: string; resolution: string };
          checks?: BatchCheck[];
          reviseChecks?: Array<{ previous: BatchCheck; replacement: BatchCheck }>;
        }>;
      };
      const previous = context.services.appState.get();
      if (parsed.allocateDatabase) {
        if (context.agentId || !previous.batchProgress)
          return toolError(
            'Only the root agent with an existing full scope can allocate database planning identities.',
          );
        if (!context.services.readBatchResource)
          return toolError(
            'No host resource identity reader is available; planning targets remain unchanged.',
          );
        const current = structuredClone(previous.batchProgress);
        const before = canonical(current);
        try {
          const allocated = await allocateDatabasePlanningTargets(
            current,
            parsed.allocateDatabase,
            (path) => context.services.readBatchResource!(path),
            context.services.abortSignal,
          );
          if (
            (await fingerprint(context.services.appState.get().batchProgress)) !==
            allocated.beforeFingerprint
          )
            throw new Error('Database ledger changed during host readback; inspect it again.');
          context.services.abortSignal.throwIfAborted();
          context.services.appState.set((latest) => {
            if (canonical(latest.batchProgress) !== before)
              throw new Error(
                'Database ledger changed before allocation commit; inspect it again.',
              );
            return { ...latest, batchProgress: allocated.batch };
          });
          const audit = allocated.batch.databaseAllocations!.at(-1)!;
          const summary = JSON.parse(batchSummary(allocated.batch));
          const result = {
            batchProgress: summary,
            databaseAllocation: {
              identity: audit.identity,
              coverage: audit.coverage,
              ledgerTargetsBefore: audit.ledgerTargetsBefore,
              ledgerTargetsAfter: audit.ledgerTargetsAfter,
              beforeFingerprint: audit.beforeFingerprint,
              afterFingerprint: audit.afterFingerprint,
              afterFingerprintScope: audit.afterFingerprintScope,
              completionAssigned: false,
            },
          };
          return toolResult(JSON.stringify(result), result);
        } catch (error) {
          return toolError(
            error instanceof Error ? error.message : String(error),
            undefined,
            'DATABASE_PLANNING_ALLOCATION_REJECTED',
          );
        }
      }
      if (parsed.list) {
        if (!previous.batchProgress) return toolError('No batch scope is registered.');
        try {
          const result = listBatchCheckpoints(previous.batchProgress, parsed.list);
          return toolResult(JSON.stringify(result), result);
        } catch (error) {
          return toolError(error instanceof Error ? error.message : String(error));
        }
      }
      if (parsed.inspect) {
        const item = previous.batchProgress?.items.find(
          (candidate) => candidate.path === parsed.inspect,
        );
        return item
          ? toolResult(JSON.stringify(item), item)
          : toolError('Target is outside the registered batch.');
      }
      let batch: BatchProgress | undefined =
        previous.batchProgress && structuredClone(previous.batchProgress);
      if (parsed.batch) {
        if (!batch) {
          batch = { id: parsed.batch.id, objective: parsed.batch.objective, scopes: [], items: [] };
        }
        let scope = batch.scopes.find((candidate) => candidate.id === parsed.batch!.id);
        if (!scope) {
          scope = { id: parsed.batch.id, objective: parsed.batch.objective, targets: [] };
          batch.scopes.push(scope);
        }
        scope.objective = parsed.batch.objective;
        batch.id = scope.id;
        batch.objective = scope.objective;
        // Scope is append-only within a task: omitting an item never drops it.
        for (const path of parsed.batch.targets) {
          if (!scope.targets.includes(path)) scope.targets.push(path);
          if (!batch.items.some((item) => item.path === path)) {
            batch.items.push({ path, status: 'pending', checks: [] });
          }
        }
        if (parsed.batch.requirementSource) {
          if (batch.requirements && batch.requirements.source !== parsed.batch.requirementSource)
            return toolError(
              'Requirement source is already bound; changing batch ID cannot replace the denominator.',
            );
          batch.requirements ??= { source: parsed.batch.requirementSource, knownIds: [], rows: [] };
        }
        if (parsed.batch.requirementIds || parsed.batch.requirementAllocations) {
          if (!batch.requirements)
            return toolError('Bind the requirement source before allocating checks.');
          if (parsed.batch.requirementIds) {
            if (
              batch.requirements.selectedIds &&
              canonical(batch.requirements.selectedIds) !== canonical(parsed.batch.requirementIds)
            )
              return toolError(
                'The selected requirement scope changed; explicitly resume a reviewed task scope.',
              );
            batch.requirements.selectedIds = [...parsed.batch.requirementIds];
          }
          if (parsed.batch.requirementAllocations) {
            const allocations = parsed.batch.requirementAllocations;
            if (
              new Set(allocations.map((row) => row.id)).size !== allocations.length ||
              allocations.some((row) =>
                row.checks.some(
                  (check) =>
                    check.target === batch!.requirements!.source ||
                    !batch!.items.some((item) => item.path === check.target),
                ),
              )
            )
              return toolError(
                'Requirement allocations need unique IDs and registered non-source targets.',
              );
            batch.requirements.allocations = structuredClone(allocations);
          }
          const source = batch.items.find((item) => item.path === batch!.requirements!.source);
          if (!source) return toolError('Register the requirement source in the batch targets.');
          source.status = 'in_progress';
          source.verification = undefined;
          batch.requirements.sourceFingerprint = undefined;
        }
      }
      if (parsed.updates?.length && !batch)
        return toolError('Register the complete batch scope first.');
      if (parsed.checkpoint) {
        if (context.agentId || !batch)
          return toolError(
            'Only the root agent with a registered full task scope can request a batch checkpoint.',
          );
        if (!parsed.checkpoint.reason?.trim())
          return toolError('A batch checkpoint requires a precise reason.');
        batch.checkpoint = { reason: parsed.checkpoint.reason.trim(), requestedAt: Date.now() };
      }
      if (batch && (parsed.batch || parsed.updates?.length)) batch.settled = false;
      for (const update of parsed.updates ?? []) {
        const item = batch!.items.find((candidate) => candidate.path === update.path);
        if (!item) return toolError(`Target is outside the registered batch: ${update.path}`);
        if (update.dependencies) {
          item.dependencies = [...new Set([...(item.dependencies ?? []), ...update.dependencies])];
        }
        if (update.status === 'blocked' && !update.reason?.trim())
          return toolError('A blocked target requires a precise reason.');
        if (update.resolveConcern) {
          if (!item.concern || update.resolveConcern.previous !== item.concern)
            return toolError(
              'Concern changed or is absent; inspect the current checkpoint before resolving it.',
            );
          if (!update.resolveConcern.resolution?.trim())
            return toolError(
              'Resolving a concern requires a user decision or authoritative evidence citation.',
            );
          item.concernResolutions ??= [];
          item.concernResolutions.push({
            at: Date.now(),
            concern: item.concern,
            resolution: update.resolveConcern.resolution.trim(),
            priorFingerprint: item.verification?.fingerprint,
          });
          item.concern = undefined;
          item.reviewed = false;
          // A genuine external blocker is independent of this semantic decision.
          if (item.status !== 'blocked') item.status = 'in_progress';
        }
        if (update.concern) {
          if (item.concern && item.concern !== update.concern)
            return toolError(
              'Resolve the recorded concern before replacing it; unresolved decisions must not be discarded.',
            );
          item.concern = update.concern;
        }
        if (update.reviseChecks?.length) {
          if (!update.reason?.trim())
            return toolError('Revising acceptance checks requires an evidence-based reason.');
          for (const revision of update.reviseChecks) {
            const index = item.checks.findIndex((check) =>
              sameBatchCheck(check, revision.previous),
            );
            if (index < 0)
              return toolError(
                `Previous check not found for ${item.path}; inspect the current checkpoint before revising it.`,
              );
            if (sameBatchCheck(revision.previous, revision.replacement)) continue;
            item.checkRevisions ??= [];
            item.checkRevisions.push({
              at: Date.now(),
              reason: update.reason.trim(),
              previous: structuredClone(item.checks[index]!),
              replacement: structuredClone(revision.replacement),
              verification: item.verification && structuredClone(item.verification),
            });
            item.checks.splice(index, 1);
            if (!item.checks.some((check) => sameBatchCheck(check, revision.replacement)))
              item.checks.splice(index, 0, structuredClone(revision.replacement));
          }
          item.status = 'in_progress';
          item.reviewed = false;
        }
        if (update.checks?.length) {
          for (const check of update.checks) {
            if (!item.checks.some((existing) => sameBatchCheck(existing, check)))
              item.checks.push(check);
          }
          item.status = 'in_progress';
        }
        if (update.status) {
          item.status = update.status === 'blocked' ? 'blocked' : 'in_progress';
          item.reviewed = update.status === 'verify';
          item.blocker = update.status === 'blocked' ? update.reason : undefined;
          if (update.status === 'blocked' && item.verification)
            item.verification.unavailable = false;
        }
      }
      try {
        if (batch) {
          for (const item of batch.items)
            for (const check of item.checks) {
              if (
                check.equalsFrom &&
                (!validBatchReference(check.equalsFrom) ||
                  !item.dependencies?.includes(check.equalsFrom.target) ||
                  'equals' in check ||
                  'contains' in check)
              )
                throw new Error(
                  'Reference checks require an exact upstream dependency and cannot mix literal predicates.',
                );
            }
          assertRequirements(batch);
          reconcileRequirementVersions(batch);
          reconcileBatchDependencies(batch);
        }
      } catch (error) {
        return toolError(error instanceof Error ? error.message : String(error));
      }
      context.services.appState.set({
        ...previous,
        todos: parsed.todos ?? previous.todos,
        batchProgress: batch,
      });
      return toolResult(
        batch ? batchSummary(batch) : `Todo list updated with ${parsed.todos?.length ?? 0} items.`,
        {
          todos: parsed.todos ?? previous.todos,
          ...(batch ? { batchProgress: JSON.parse(batchSummary(batch)) } : {}),
        },
      );
    },
  };
}
