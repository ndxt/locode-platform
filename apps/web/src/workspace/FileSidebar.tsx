import { useState } from 'react'
import {
  ChevronRight,
  FileCode2,
  Folder,
  FolderOpen,
  FolderUp,
  Plus,
  Search,
  Trash2,
  Upload,
} from 'lucide-react'
import type { DirEntry } from '@local/claude-code-agent-runtime/browser'
import { fileBadge } from './fileMeta.js'

export interface FileNode extends DirEntry {
  children?: FileNode[]
}

export function FileSidebar({
  tree,
  filter,
  loading,
  selectedFile,
  canClear,
  onFilterChange,
  onCreateFile,
  onImportFiles,
  onImportFolder,
  onClearWorkspace,
  onOpenFile,
  onDeleteFile,
}: {
  tree: FileNode[]
  filter: string
  loading: boolean
  selectedFile?: string
  canClear: boolean
  onFilterChange(value: string): void
  onCreateFile(): void
  onImportFiles(): void
  onImportFolder(): void
  onClearWorkspace(): void
  onOpenFile(path: string): void
  onDeleteFile(path: string): void
}) {
  return (
    <aside className="sidebar file-sidebar">
      <div className="file-sidebar-header">
        <strong>Files</strong>
        <div className="header-actions compact-actions">
          <button className="icon-button" onClick={onCreateFile} title="New file">
            <Plus size={16} />
          </button>
          <button className="icon-button" onClick={onImportFiles} title="Import files">
            <Upload size={16} />
          </button>
          <button className="icon-button" onClick={onImportFolder} title="Import folder">
            <FolderUp size={16} />
          </button>
          <button className="icon-button danger-button" disabled={!canClear} onClick={onClearWorkspace} title="Clear workspace">
            <Trash2 size={16} />
          </button>
        </div>
      </div>
      <label className="search-box file-search">
        <Search size={15} />
        <input value={filter} onChange={event => onFilterChange(event.target.value)} placeholder="Filter files..." />
        <span className="kbd-hint">⌘ K</span>
      </label>
      <div className="file-tree">
        {loading ? <div className="muted">Loading</div> : tree.map(node => (
          <FileTreeNode
            key={node.path}
            node={node}
            selectedFile={selectedFile}
            onOpen={onOpenFile}
            onDelete={onDeleteFile}
          />
        ))}
      </div>
    </aside>
  )
}

function FileTreeNode({
  node,
  selectedFile,
  onOpen,
  onDelete,
}: {
  node: FileNode
  selectedFile?: string
  onOpen(path: string): void
  onDelete(path: string): void
}) {
  const [open, setOpen] = useState(true)
  if (node.isDirectory) {
    return (
      <div className="tree-group">
        <button className="tree-row tree-directory" onClick={() => setOpen(prev => !prev)}>
          <ChevronRight className={open ? 'chevron open' : 'chevron'} size={14} />
          {open ? <FolderOpen size={16} /> : <Folder size={16} />}
          <span>{node.name}</span>
        </button>
        {open && <div className="tree-children">
          {(node.children ?? []).map(child => (
            <FileTreeNode key={child.path} node={child} selectedFile={selectedFile} onOpen={onOpen} onDelete={onDelete} />
          ))}
        </div>}
      </div>
    )
  }
  return (
    <div className={selectedFile === node.path ? 'tree-row-wrap selected' : 'tree-row-wrap'}>
      <button className="tree-row tree-file" onClick={() => onOpen(node.path)}>
        <FileCode2 size={14} />
        <span className="file-badge">{fileBadge(node.path)}</span>
        <span>{node.name}</span>
      </button>
      <button className="tree-row-action" onClick={() => onDelete(node.path)} title={`Delete ${node.name}`}>
        <Trash2 size={14} />
      </button>
    </div>
  )
}
