import { structuredPatch as createStructuredPatch } from 'diff'
import type { StructuredPatchHunk } from '../../protocol/tools.js'

const CONTEXT_LINES = 3
const DIFF_TIMEOUT_MS = 5_000
const AMPERSAND_TOKEN = '<<:AMPERSAND_TOKEN:>>'
const DOLLAR_TOKEN = '<<:DOLLAR_TOKEN:>>'

export function structuredPatch(
  oldContent: string,
  newContent: string,
): StructuredPatchHunk[] {
  if (oldContent === newContent) return []
  const patch = createStructuredPatch(
    'file',
    'file',
    escapeForDiff(oldContent),
    escapeForDiff(newContent),
    undefined,
    undefined,
    {
      context: CONTEXT_LINES,
      timeout: DIFF_TIMEOUT_MS,
    },
  )
  return patch?.hunks.map(hunk => ({
    oldStart: hunk.oldStart,
    oldLines: hunk.oldLines,
    newStart: hunk.newStart,
    newLines: hunk.newLines,
    lines: hunk.lines.map(unescapeFromDiff),
  })) ?? []
}

function escapeForDiff(value: string): string {
  return value.replaceAll('&', AMPERSAND_TOKEN).replaceAll('$', DOLLAR_TOKEN)
}

function unescapeFromDiff(value: string): string {
  return value.replaceAll(AMPERSAND_TOKEN, '&').replaceAll(DOLLAR_TOKEN, '$')
}
