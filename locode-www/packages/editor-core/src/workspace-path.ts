/** Convert a VFS node path to its project-relative path without changing directory names. */
export function toWorkspaceRelativePath(path: string): string {
  return path.replace(/\\/g, '/').replace(/^\/+/, '');
}
