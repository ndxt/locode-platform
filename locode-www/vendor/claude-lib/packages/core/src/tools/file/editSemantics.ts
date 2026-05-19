import type { FileEdit, StructuredPatchHunk } from '../../protocol/tools.js'
import { structuredPatch } from './diff.js'

const LEFT_SINGLE = '‘'
const RIGHT_SINGLE = '’'
const LEFT_DOUBLE = '“'
const RIGHT_DOUBLE = '”'

export function normalizeQuotes(value: string): string {
  return value
    .replaceAll(LEFT_SINGLE, "'")
    .replaceAll(RIGHT_SINGLE, "'")
    .replaceAll(LEFT_DOUBLE, '"')
    .replaceAll(RIGHT_DOUBLE, '"')
}

export function findActualString(fileContent: string, searchString: string): string | null {
  if (fileContent.includes(searchString)) return searchString
  const normalizedFile = normalizeQuotes(fileContent)
  const normalizedSearch = normalizeQuotes(searchString)
  const index = normalizedFile.indexOf(normalizedSearch)
  if (index === -1) return null
  return fileContent.slice(index, index + searchString.length)
}

export function applyEditToFile(
  originalContent: string,
  oldString: string,
  newString: string,
  replaceAll = false,
): string {
  const replace = replaceAll
    ? (content: string, oldValue: string, newValue: string) =>
        content.replaceAll(oldValue, () => newValue)
    : (content: string, oldValue: string, newValue: string) =>
        content.replace(oldValue, () => newValue)

  if (newString !== '') return replace(originalContent, oldString, newString)

  const stripTrailingNewline =
    !oldString.endsWith('\n') && originalContent.includes(`${oldString}\n`)
  return stripTrailingNewline
    ? replace(originalContent, `${oldString}\n`, newString)
    : replace(originalContent, oldString, newString)
}

export function applyEditsToFile(originalContent: string, edits: FileEdit[]): string {
  let next = originalContent
  for (const edit of edits) {
    next = applyEditToFile(next, edit.old_string, edit.new_string, edit.replace_all ?? false)
  }
  return next
}

export function getPatchForEdit(options: {
  fileContents: string
  oldString: string
  newString: string
  replaceAll?: boolean
}): { patch: StructuredPatchHunk[]; updatedFile: string } {
  const updatedFile = applyEditToFile(
    options.fileContents,
    options.oldString,
    options.newString,
    options.replaceAll ?? false,
  )
  return {
    patch: structuredPatch(options.fileContents, updatedFile),
    updatedFile,
  }
}
