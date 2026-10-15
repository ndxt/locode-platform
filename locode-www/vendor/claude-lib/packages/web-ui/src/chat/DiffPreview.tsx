import { formatPreview } from './format.js';
import { formatWorkspaceToolValue, useWorkspaceRoot } from './workspacePathDisplay.js';

export function DiffPreview({ preview, compact = false }: { preview: unknown; compact?: boolean }) {
  const workspaceRoot = useWorkspaceRoot();
  return (
    <pre className={compact ? 'diff-preview compact' : 'diff-preview'}>
      {formatPreview(formatWorkspaceToolValue(preview, workspaceRoot))}
    </pre>
  );
}
