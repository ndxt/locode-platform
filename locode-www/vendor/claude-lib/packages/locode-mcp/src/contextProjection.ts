import type { LocodeArtifactService } from './artifactService.js';
import { readApplicationWorkspaceConfiguration } from '@shenbi/schema';
import type { LocodeArtifactRef, LocodeArtifactSummary } from './types.js';

function workspaceSummary(appSetUp: unknown) {
  let setup = appSetUp;
  if (typeof setup === 'string') {
    try {
      setup = JSON.parse(setup);
    } catch {
      setup = undefined;
    }
  }
  return readApplicationWorkspaceConfiguration(
    setup && typeof setup === 'object' && !Array.isArray(setup)
      ? (setup as Record<string, unknown>).workspace
      : undefined,
  );
}

export function contextPage(input: { offset?: unknown; limit?: unknown }) {
  const offset = input.offset ?? 0;
  const limit = input.limit ?? 50;
  if (
    !Number.isSafeInteger(offset) ||
    (offset as number) < 0 ||
    !Number.isSafeInteger(limit) ||
    (limit as number) < 1 ||
    (limit as number) > 100
  ) {
    throw new Error(
      'offset must be a nonnegative safe integer; limit must be an integer from 1 to 100.',
    );
  }
  return { offset: offset as number, limit: limit as number };
}

export function artifactSummary(ref: LocodeArtifactRef): LocodeArtifactSummary {
  return {
    fileId: ref.fileId,
    fileType: ref.fileType,
    name: ref.name,
    ...(typeof ref.raw.docType === 'string' ? { docType: ref.raw.docType } : {}),
    ...(ref.moduleId ? { moduleId: ref.moduleId } : {}),
    ...(ref.path ? { path: ref.path } : {}),
    ...(ref.routeUrl ? { routeUrl: ref.routeUrl } : {}),
  };
}

/** The public read already carries the full document in source or parsed content. */
export function projectFileRead(read: Awaited<ReturnType<LocodeArtifactService['readFile']>>) {
  const raw = { ...read.ref.raw };
  // Keep identity/version metadata and the internal read intact for verification.
  delete raw.docContent;
  return { ...read, ref: { ...read.ref, raw } };
}

export function projectApplicationContext(
  context: Awaited<ReturnType<LocodeArtifactService['getContext']>>,
  options: { offset: number; limit: number; moduleId?: string; includeDescriptions?: boolean },
) {
  const { application, modules, artifacts, defaultModuleIds, skills, skillBundle } = context;
  const selected = modules
    .filter((module) => !options.moduleId || module.moduleId === options.moduleId)
    .sort((a, b) => a.moduleId.localeCompare(b.moduleId));
  const page = selected.slice(options.offset, options.offset + options.limit);
  const nextOffset = options.offset + page.length;
  const counts: Record<string, number> = {};
  for (const ref of artifacts) counts[ref.fileType] = (counts[ref.fileType] ?? 0) + 1;
  return {
    application: {
      applicationId: application.applicationId,
      appName: application.appName,
      topUnit: application.topUnit,
      tenantName: application.tenantName,
      workspace: workspaceSummary(application.raw.appSetUp),
      ...description(application.raw, 'applicationDesc', options.includeDescriptions),
    },
    modules: page.map((module) => ({
      moduleId: module.moduleId,
      applicationId: module.applicationId,
      moduleName: module.moduleName,
      preModuleId: module.preModuleId,
      moduleType: module.moduleType,
      orderInd: module.orderInd,
      ...description(module.raw, 'moduleDesc', options.includeDescriptions),
    })),
    modulePage: {
      ...contextPage(options),
      total: selected.length,
      hasMore: nextOffset < selected.length,
      nextOffset: nextOffset < selected.length ? nextOffset : null,
    },
    artifactCounts: { total: artifacts.length, byType: counts },
    defaultModuleIds,
    skills,
    skillBundle: { bundleVersion: skillBundle.bundleVersion },
    discovery:
      'Use file_search with offset/limit to enumerate every artifact, then file_read by stable ID for content. For a selected module, pass its exact moduleId to file_search together with query/fileType; keep all filters while following nextOffset. Use context_get includeDescriptions:true (optionally moduleId) for application/module requirements. Pages reflect a live catalog; restart enumeration if it changes. This summary is not runtime permission or publication evidence.',
  };
}

function description(raw: Record<string, unknown>, key: string, include?: boolean) {
  const value = typeof raw[key] === 'string' ? (raw[key] as string) : '';
  return { hasDescription: Boolean(value), ...(include ? { [key]: value } : {}) };
}
