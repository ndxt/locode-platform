import { createContext, useContext } from 'react';

/** Presentation only: runtime paths and event records retain their original identity. */
export const WorkspacePathDisplayContext = createContext<string | undefined>(undefined);

export function useWorkspaceRoot(): string | undefined {
  return useContext(WorkspacePathDisplayContext);
}

export function formatWorkspacePath(path: string, root?: string): string {
  const base = normalizedRoot(root);
  if (!base) return path;
  const normalized = path.replace(/\\/g, '/');
  if (normalized === base || normalized === `${base}/`) return '.';
  return normalized.startsWith(`${base}/`) ? normalized.slice(base.length + 1) : path;
}

/** For tool-generated status text, never for document bodies, patches or model prose. */
export function formatWorkspacePathText(text: string, root?: string): string {
  const base = normalizedRoot(root);
  if (!base) return text;
  const escaped = base.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return text.replace(
    new RegExp('(^|[\\s`"\'(\\[])' + escaped + '(/|(?=$|[\\s`"\')\\],;]))', 'g'),
    (_match, prefix: string, slash: string) => `${prefix}${slash ? '' : '.'}`,
  );
}

const pathFields = new Set([
  'path',
  'filePath',
  'file_path',
  'sourcePath',
  'source_path',
  'destinationPath',
  'destination_path',
  'cwd',
  'outputFile',
]);
const bodyFields = new Set([
  'content',
  'old_string',
  'new_string',
  'oldString',
  'newString',
  'structuredPatch',
  'lines',
  'plan',
]);

/** Copy path metadata for display without rewriting file contents or tool arguments. */
export function formatWorkspaceToolValue(value: unknown, root?: string): unknown {
  if (!root || !value || typeof value !== 'object') return value;
  if (Array.isArray(value)) return value.map((entry) => formatWorkspaceToolValue(entry, root));
  if (Object.getPrototypeOf(value) !== Object.prototype) return value;
  return Object.fromEntries(
    Object.entries(value).map(([key, entry]) => [
      key,
      pathFields.has(key) && typeof entry === 'string'
        ? formatWorkspacePath(entry, root)
        : bodyFields.has(key)
          ? entry
          : formatWorkspaceToolValue(entry, root),
    ]),
  );
}

export function isWorkspaceFileTool(toolName: string): boolean {
  return [
    'Read',
    'Write',
    'Edit',
    'MultiEdit',
    'Move',
    'Delete',
    'CreateDirectory',
    'LS',
    'Glob',
    'Grep',
  ].includes(toolName);
}

function normalizedRoot(root?: string): string | undefined {
  return root?.replace(/\\/g, '/').replace(/\/+$/g, '') || undefined;
}
