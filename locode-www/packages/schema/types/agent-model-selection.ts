/** Value stored by the AgentBubble modelSelection property. */
export function encodeAgentModelSelection(provider: string, model: string): string {
  return `${encodeURIComponent(provider)}::${encodeURIComponent(model)}`;
}

export function parseAgentRuntimeModelSelection(
  selection: string | undefined,
): { modelProvider: string; model: string } | undefined {
  const value = selection?.trim();
  if (!value) return undefined;
  const separatorIndex = value.indexOf('::');
  if (separatorIndex <= 0 || separatorIndex >= value.length - 2) return undefined;
  const modelProvider = decodeModelSelectionPart(value.slice(0, separatorIndex)).trim();
  const model = decodeModelSelectionPart(value.slice(separatorIndex + 2)).trim();
  return modelProvider && model ? { modelProvider, model } : undefined;
}

function decodeModelSelectionPart(value: string): string {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
