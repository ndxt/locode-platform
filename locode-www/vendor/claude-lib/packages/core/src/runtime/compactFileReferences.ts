/** Retention is selective; fidelity is mandatory only for references that survive. */
export const COMPACT_FILE_REFERENCE_POLICY = [
  'You may discard file contents and file references that are no longer relevant to the current task.',
  'If you retain a file reference, copy its entire original path and filename verbatim, including directories, spaces, case, and extension.',
  'Do not abbreviate, paraphrase, translate, normalize, or truncate a retained path; do not replace it with a basename when the original path is available.',
  'If the budget cannot fit a complete reference, omit that reference rather than leaving a partial one. Do not keep a permanent inventory of every file.',
  'If a needed path is missing later, rediscover it from the saved plan or file listing instead of reconstructing it from a shortened name.',
].join(' ');

/**
 * A budget cut must not leave part of a file reference behind. Conservatively
 * discard the boundary line if it contains a path/filename. Earlier complete
 * lines survive; unrelated references may be discarded with the rest of history.
 */
export function clipCompactText(text: string, maxChars: number): string {
  if (text.length <= maxChars) return text;
  const limit = Math.max(0, maxChars);
  const lineStart = text.lastIndexOf('\n', limit - 1) + 1;
  const nextNewline = text.indexOf('\n', limit);
  const boundaryLine = text.slice(lineStart, nextNewline < 0 ? text.length : nextNewline);
  const hasFileReference =
    /(?:[a-zA-Z]:[\\/]|skill:\/\/|(?:^|[\s`"'(])(?:\/|\.\.?[\\/])|[\p{L}\p{N}_-]+\.[a-zA-Z][a-zA-Z0-9]{0,15}(?=$|[\s`"'),;:}\]。；，]))/u.test(
      boundaryLine,
    );
  return text.slice(0, hasFileReference ? lineStart : limit).trimEnd();
}
