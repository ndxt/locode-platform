import { formatPreview } from './format.js'

export function DiffPreview({ preview, compact = false }: { preview: unknown; compact?: boolean }) {
  return (
    <pre className={compact ? 'diff-preview compact' : 'diff-preview'}>
      {formatPreview(preview)}
    </pre>
  )
}
