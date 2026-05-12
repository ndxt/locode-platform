import type { StructuredPatchHunk } from '../../protocol/tools.js'

export function structuredPatch(
  oldContent: string,
  newContent: string,
): StructuredPatchHunk[] {
  if (oldContent === newContent) return []
  const oldLines = oldContent.split('\n')
  const newLines = newContent.split('\n')

  let prefix = 0
  while (
    prefix < oldLines.length &&
    prefix < newLines.length &&
    oldLines[prefix] === newLines[prefix]
  ) {
    prefix++
  }

  let oldSuffix = oldLines.length - 1
  let newSuffix = newLines.length - 1
  while (
    oldSuffix >= prefix &&
    newSuffix >= prefix &&
    oldLines[oldSuffix] === newLines[newSuffix]
  ) {
    oldSuffix--
    newSuffix--
  }

  const contextStart = Math.max(0, prefix - 3)
  const contextEndOld = Math.min(oldLines.length - 1, oldSuffix + 3)
  const contextEndNew = Math.min(newLines.length - 1, newSuffix + 3)
  const lines: string[] = []

  for (let i = contextStart; i < prefix; i++) lines.push(` ${oldLines[i] ?? ''}`)
  for (let i = prefix; i <= oldSuffix; i++) lines.push(`-${oldLines[i] ?? ''}`)
  for (let i = prefix; i <= newSuffix; i++) lines.push(`+${newLines[i] ?? ''}`)
  const trailingContext = Math.max(contextEndOld, contextEndNew)
  for (let i = oldSuffix + 1; i <= trailingContext && i < oldLines.length; i++) {
    lines.push(` ${oldLines[i] ?? ''}`)
  }

  return [
    {
      oldStart: contextStart + 1,
      oldLines: Math.max(0, contextEndOld - contextStart + 1),
      newStart: contextStart + 1,
      newLines: Math.max(0, contextEndNew - contextStart + 1),
      lines,
    },
  ]
}
