export type JsonSchema = {
  type: 'object'
  properties?: Record<string, unknown>
  required?: string[]
  additionalProperties?: boolean
  [key: string]: unknown
}

export interface RuntimeToolSchema {
  name: string
  description: string
  inputSchema: JsonSchema
}

export interface RuntimeToolCall {
  id: string
  name: string
  input: unknown
}

export interface StructuredPatchHunk {
  oldStart: number
  oldLines: number
  newStart: number
  newLines: number
  lines: string[]
}

export interface FileEdit {
  old_string: string
  new_string: string
  replace_all?: boolean
}
