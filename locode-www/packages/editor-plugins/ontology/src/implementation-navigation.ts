import {
  getFileOptionRuntimeId,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import { record } from './model-graph';
import { OntologyUiError } from './i18n';

export function isNavigableImplementation(value: unknown): value is {
  kind: 'dde-api';
  optApiId: string;
  nodeId?: string;
} {
  return Boolean(
    record(value) &&
    value.kind === 'dde-api' &&
    typeof value.optApiId === 'string' &&
    value.optApiId.trim() &&
    (value.nodeId === undefined || typeof value.nodeId === 'string'),
  );
}

/** Resolve a runtime identity against authorized workspace options; never guess a storage ID. */
export async function revealImplementation(context: PluginContext, value: unknown) {
  if (!isNavigableImplementation(value))
    throw new OntologyUiError('implementationNavigation.pending');
  const filesystem = getPluginStorageAccess(context).filesystem;
  if (!filesystem?.queryFileOptions || !context.commands)
    throw new OntologyUiError('implementationNavigation.unavailable');
  const matches = filesystem
    .queryFileOptions('api')
    .filter((option) => getFileOptionRuntimeId(option) === value.optApiId.trim());
  if (!matches.length) throw new OntologyUiError('implementationNavigation.notFound');
  if (matches.length !== 1) throw new OntologyUiError('implementationNavigation.ambiguous');
  const fileId = matches[0]!.rawValue;
  if (!fileId) throw new OntologyUiError('implementationNavigation.notFound');
  const nodeId = value.nodeId?.trim();
  const result = await context.commands.execute('engine.openResource', {
    fileId,
    preview: false,
    ...(nodeId ? { focusTarget: { kind: 'gateway-node', id: nodeId } } : {}),
  });
  if (!record(result) || result.opened !== true)
    throw new OntologyUiError('implementationNavigation.openFailed', {
      reason: record(result) && typeof result.reason === 'string' ? result.reason : '',
    });
  return result;
}
