/** Shared by embedded local creation and backend artifact commits. Existing IDs remain authoritative. */
export function workspaceDirectoryId(pathParts: readonly string[]): string {
  const value = pathParts.join('/');
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return `dir_${(hash >>> 0).toString(16).padStart(8, '0')}`;
}
