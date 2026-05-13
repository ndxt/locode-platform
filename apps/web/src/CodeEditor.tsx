import { useEffect, useRef } from 'react'
import { basicSetup, EditorView } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { markdown } from '@codemirror/lang-markdown'
import { fileLanguage } from './workspace/fileMeta.js'

export interface CodeEditorStatus {
  line: number
  column: number
  language: string
  lineEndings: 'LF' | 'CRLF'
}

interface CodeEditorProps {
  path?: string
  value: string
  lineEndings?: 'LF' | 'CRLF'
  onChange(value: string): void
  onStatusChange?(status: CodeEditorStatus): void
}

export function CodeEditor({ path, value, lineEndings = 'LF', onChange, onStatusChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  const onStatusChangeRef = useRef(onStatusChange)
  onChangeRef.current = onChange
  onStatusChangeRef.current = onStatusChange

  useEffect(() => {
    if (!hostRef.current) return
    const language = fileLanguage(path)
    const emitStatus = (view: EditorView) => {
      onStatusChangeRef.current?.(statusForView(view, language, lineEndings))
    }
    const view = new EditorView({
      parent: hostRef.current,
      state: EditorState.create({
        doc: value,
        extensions: [
          basicSetup,
          languageForPath(path),
          EditorView.lineWrapping,
          EditorView.updateListener.of(update => {
            if (update.docChanged) onChangeRef.current(update.state.doc.toString())
            if (update.docChanged || update.selectionSet) emitStatus(update.view)
          }),
        ],
      }),
    })
    viewRef.current = view
    emitStatus(view)
    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [lineEndings, path])

  useEffect(() => {
    const view = viewRef.current
    if (!view) return
    const current = view.state.doc.toString()
    if (current === value) return
    view.dispatch({
      changes: { from: 0, to: current.length, insert: value },
    })
  }, [value])

  return <div className="code-editor" ref={hostRef} />
}

function statusForView(view: EditorView, language: string, lineEndings: 'LF' | 'CRLF'): CodeEditorStatus {
  const head = view.state.selection.main.head
  const line = view.state.doc.lineAt(head)
  return {
    line: line.number,
    column: head - line.from + 1,
    language,
    lineEndings,
  }
}

function languageForPath(path: string | undefined) {
  const normalized = path?.toLowerCase() ?? ''
  if (normalized.endsWith('.md') || normalized.endsWith('.markdown')) return markdown()
  if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(normalized)) return javascript({ typescript: /\.(ts|tsx)$/.test(normalized), jsx: /\.(jsx|tsx)$/.test(normalized) })
  return []
}
