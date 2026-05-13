import { useEffect, useRef } from 'react'
import { basicSetup, EditorView } from 'codemirror'
import { EditorState } from '@codemirror/state'
import { javascript } from '@codemirror/lang-javascript'
import { markdown } from '@codemirror/lang-markdown'

interface CodeEditorProps {
  path?: string
  value: string
  onChange(value: string): void
}

export function CodeEditor({ path, value, onChange }: CodeEditorProps) {
  const hostRef = useRef<HTMLDivElement | null>(null)
  const viewRef = useRef<EditorView | null>(null)
  const onChangeRef = useRef(onChange)
  onChangeRef.current = onChange

  useEffect(() => {
    if (!hostRef.current) return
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
          }),
        ],
      }),
    })
    viewRef.current = view
    return () => {
      view.destroy()
      viewRef.current = null
    }
  }, [path])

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

function languageForPath(path: string | undefined) {
  const normalized = path?.toLowerCase() ?? ''
  if (normalized.endsWith('.md') || normalized.endsWith('.markdown')) return markdown()
  if (/\.(js|jsx|ts|tsx|mjs|cjs)$/.test(normalized)) return javascript({ typescript: /\.(ts|tsx)$/.test(normalized), jsx: /\.(jsx|tsx)$/.test(normalized) })
  return []
}
