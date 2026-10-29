export interface FileResourcePath {
  libraryId: string;
  folderPath: string;
  fileName: string;
  path: string;
}

/** Parse a library-relative resource path, with an optional explicit library prefix. */
export function parseFileResourcePath(
  value: string,
  defaultLibraryId = '',
): FileResourcePath | undefined {
  const separatorIndex = value.indexOf(':');
  const libraryId = separatorIndex < 0 ? defaultLibraryId : value.slice(0, separatorIndex).trim();
  const path = (separatorIndex < 0 ? value : value.slice(separatorIndex + 1)).replace(/\\/g, '/');
  const segments = path.split('/');
  if (
    (separatorIndex >= 0 && !libraryId) ||
    segments.some(
      (segment) => !segment || segment === '.' || segment === '..' || segment.includes(':'),
    )
  ) {
    return undefined;
  }
  const fileName = segments.at(-1)!;
  return { libraryId, folderPath: segments.slice(0, -1).join('/'), fileName, path };
}

/** Build the API-relative browse route; the host supplies its deployment API prefix. */
export function buildFileBrowsePath(value: string, defaultLibraryId: string): string | undefined {
  const resource = parseFileResourcePath(value, defaultLibraryId);
  if (!resource?.libraryId) return undefined;
  return `/file/browse/${[resource.libraryId, ...resource.path.split('/')]
    .map(encodeURIComponent)
    .join('/')}`;
}
