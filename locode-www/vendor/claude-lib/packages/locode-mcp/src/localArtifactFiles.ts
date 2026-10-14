import { lstat, readFile, realpath, stat } from 'node:fs/promises';
import { basename, isAbsolute, relative, resolve, sep } from 'node:path';
import type { LocodeArtifactInput, LocodeReactPageCodeUseCase } from './types.js';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  resolveLegacyLocodeToolName,
  resolveLocodeToolWireName,
} from './toolDefinitions.js';
import { sanitizeLocodeMcpMessage } from './outputSanitizer.js';
import { summarizeLocodeToolInput, type LocodeToolInputDiagnostic } from './toolInputValidation.js';

export const LOCODE_LOCAL_FILES_DISABLED_CODE = 'LOCODE_LOCAL_FILES_DISABLED' as const;
export const LOCODE_LOCAL_FILE_INVALID_CODE = 'LOCODE_LOCAL_FILE_INVALID' as const;
export const LOCODE_LOCAL_ARTIFACT_MAX_BYTES = 2 * 1024 * 1024;

const LOCAL_FILE_TOOL_NAMES = new Set([
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
]);

type LocalFileReference = {
  path: string;
  codePageUseCase?: LocodeReactPageCodeUseCase;
};

export class LocodeLocalArtifactFileError extends Error {
  readonly code: typeof LOCODE_LOCAL_FILES_DISABLED_CODE | typeof LOCODE_LOCAL_FILE_INVALID_CODE;
  readonly issues: string[];

  constructor(
    code: typeof LOCODE_LOCAL_FILES_DISABLED_CODE | typeof LOCODE_LOCAL_FILE_INVALID_CODE,
    detail: string,
  ) {
    super(`${code}: ${detail}`);
    this.name = 'LocodeLocalArtifactFileError';
    this.code = code;
    this.issues = [sanitizeLocodeMcpMessage(detail)];
  }

  toDiagnostic(serverVersion: string, toolName: string, input: unknown): LocodeToolInputDiagnostic {
    return {
      code: this.code,
      message: this.message,
      serverVersion,
      toolName: resolveLocodeToolWireName(toolName),
      ...summarizeLocodeToolInput(input),
      issues: this.issues,
      issueCount: this.issues.length,
      issuesTruncated: false,
    };
  }
}

/** Hydrate external stdio localFiles into an immutable in-memory artifact batch. */
export async function hydrateLocodeLocalArtifactFiles(
  name: string,
  input: Record<string, unknown>,
  env: NodeJS.ProcessEnv = process.env,
): Promise<Record<string, unknown>> {
  const legacyName = resolveLegacyLocodeToolName(name);
  if (!LOCAL_FILE_TOOL_NAMES.has(legacyName) || !Array.isArray(input.localFiles)) return input;

  const root = await resolveLocalArtifactRoot(env.LOCODE_MCP_LOCAL_ARTIFACT_ROOT);
  const references = input.localFiles as LocalFileReference[];
  const artifacts: LocodeArtifactInput[] = [];
  for (const [index, reference] of references.entries()) {
    artifacts.push(await readLocalArtifact(root, reference, index));
  }
  const { localFiles: _localFiles, ...rest } = input;
  void _localFiles;
  return { ...rest, artifacts };
}

export async function resolveLocalArtifactRoot(
  configuredRoot: string | undefined,
): Promise<string> {
  const root = configuredRoot?.trim();
  if (!root) {
    throw new LocodeLocalArtifactFileError(
      LOCODE_LOCAL_FILES_DISABLED_CODE,
      'localFiles is disabled. Set LOCODE_MCP_LOCAL_ARTIFACT_ROOT to an absolute project directory and restart the MCP server.',
    );
  }
  if (!isAbsolute(root)) {
    throw new LocodeLocalArtifactFileError(
      LOCODE_LOCAL_FILES_DISABLED_CODE,
      'LOCODE_MCP_LOCAL_ARTIFACT_ROOT must be an absolute path.',
    );
  }
  const rootInfo = await lstat(root).catch(() => undefined);
  if (!rootInfo?.isDirectory() || rootInfo.isSymbolicLink()) {
    throw new LocodeLocalArtifactFileError(
      LOCODE_LOCAL_FILES_DISABLED_CODE,
      'LOCODE_MCP_LOCAL_ARTIFACT_ROOT must be an existing non-symlink directory.',
    );
  }
  const canonicalRoot = await realpath(root).catch(() => undefined);
  if (!canonicalRoot) {
    throw new LocodeLocalArtifactFileError(
      LOCODE_LOCAL_FILES_DISABLED_CODE,
      'LOCODE_MCP_LOCAL_ARTIFACT_ROOT cannot be resolved safely.',
    );
  }
  return canonicalRoot;
}

async function readLocalArtifact(
  root: string,
  reference: LocalFileReference,
  index: number,
): Promise<LocodeArtifactInput> {
  if (reference.path.split(/[\\/]+/u).includes('..')) {
    throw invalidFile(index, 'parent-directory segments are not allowed.');
  }
  const candidate = resolve(root, reference.path);
  assertInsideRoot(root, candidate, index);
  await assertNoSymlinkSegments(root, candidate, index);
  const canonical = await realpath(candidate).catch(() => undefined);
  if (!canonical) throw invalidFile(index, 'file does not exist.');
  assertInsideRoot(root, canonical, index);
  const fileStats = await stat(canonical).catch(() => undefined);
  if (!fileStats?.isFile())
    throw invalidFile(index, 'path must reference a readable regular file.');
  if (fileStats.size > LOCODE_LOCAL_ARTIFACT_MAX_BYTES) {
    throw invalidFile(index, `file exceeds the ${LOCODE_LOCAL_ARTIFACT_MAX_BYTES}-byte limit.`);
  }
  const fileType = inferFileType(canonical, index);
  const source = await readFile(canonical, 'utf8').catch(() => undefined);
  if (source === undefined) throw invalidFile(index, 'file cannot be read.');
  if (Buffer.byteLength(source, 'utf8') > LOCODE_LOCAL_ARTIFACT_MAX_BYTES) {
    throw invalidFile(index, `file exceeds the ${LOCODE_LOCAL_ARTIFACT_MAX_BYTES}-byte limit.`);
  }
  const displayPath = relative(root, canonical).split(sep).join('/');
  if (fileType === 'react-page') {
    if (!reference.codePageUseCase) {
      throw invalidFile(index, 'codePageUseCase is required for .page.tsx files.');
    }
    return {
      fileType,
      source,
      codePageUseCase: reference.codePageUseCase,
      path: displayPath,
      name: basename(displayPath, '.page.tsx'),
    };
  }
  let content: unknown;
  try {
    content = JSON.parse(source);
  } catch {
    throw invalidFile(index, 'file must contain valid JSON.');
  }
  if (!isRecord(content)) throw invalidFile(index, 'JSON root must be an object.');
  return {
    fileType,
    content,
    path: displayPath,
    ...(typeof content.id === 'string' ? { fileId: content.id } : {}),
    ...(typeof content.name === 'string' ? { name: content.name } : {}),
    ...(typeof content.moduleId === 'string' ? { moduleId: content.moduleId } : {}),
  };
}

function inferFileType(path: string, index: number): LocodeArtifactInput['fileType'] {
  const normalized = path.toLowerCase();
  if (normalized.endsWith('.page.tsx')) return 'react-page';
  if (normalized.endsWith('.page.json')) return 'page';
  if (normalized.endsWith('.mobile.json')) return 'mobile';
  if (normalized.endsWith('.api.json')) return 'api';
  if (normalized.endsWith('.flow.json')) return 'flow';
  throw invalidFile(
    index,
    'unsupported extension; expected .page.json, .mobile.json, .api.json, .flow.json, or .page.tsx.',
  );
}

function assertInsideRoot(root: string, candidate: string, index: number): void {
  const result = relative(root, candidate);
  if (result === '' || (!result.startsWith(`..${sep}`) && result !== '..' && !isAbsolute(result))) {
    return;
  }
  throw invalidFile(index, 'path resolves outside LOCODE_MCP_LOCAL_ARTIFACT_ROOT.');
}

async function assertNoSymlinkSegments(
  root: string,
  candidate: string,
  index: number,
): Promise<void> {
  const segments = relative(root, candidate).split(sep).filter(Boolean);
  let current = root;
  for (const segment of segments) {
    current = resolve(current, segment);
    const info = await lstat(current).catch(() => undefined);
    if (!info) throw invalidFile(index, 'file does not exist.');
    if (info.isSymbolicLink()) throw invalidFile(index, 'symbolic links are not allowed.');
  }
}

function invalidFile(index: number, detail: string): LocodeLocalArtifactFileError {
  return new LocodeLocalArtifactFileError(
    LOCODE_LOCAL_FILE_INVALID_CODE,
    `localFiles[${index}] ${detail}`,
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}
