import { type CSSProperties, useState } from 'react'
import {
  VscChevronRight,
  VscCloudUpload,
  VscFile,
  VscFileBinary,
  VscFileCode,
  VscFileMedia,
  VscFilePdf,
  VscFileZip,
  VscFolder,
  VscFolderOpened,
  VscNewFile,
  VscNewFolder,
  VscSearch,
  VscSettingsGear,
  VscSymbolFile,
  VscTrash,
} from 'react-icons/vsc'
import {
  SiCss,
  SiGit,
  SiHtml5,
  SiJavascript,
  SiJson,
  SiMarkdown,
  SiNpm,
  SiPnpm,
  SiTypescript,
  SiVite,
  SiVitest,
  SiVuedotjs,
  SiYaml,
} from 'react-icons/si'
import type { IconType } from 'react-icons'
import type { DirEntry } from '@local/claude-code-agent-runtime/browser'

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
  onOpenFile(path: string, options?: { pinned?: boolean }): void
  onDeleteFile(path: string): void
}) {
  return (
    <aside className="sidebar file-sidebar">
      <div className="file-sidebar-header">
        <strong>Files</strong>
        <div className="header-actions compact-actions">
          <button className="icon-button" onClick={onCreateFile} title="New file">
            <VscNewFile />
          </button>
          <button className="icon-button" onClick={onImportFiles} title="Import files">
            <VscCloudUpload />
          </button>
          <button className="icon-button" onClick={onImportFolder} title="Import folder">
            <VscNewFolder />
          </button>
          <button className="icon-button danger-button" disabled={!canClear} onClick={onClearWorkspace} title="Clear workspace">
            <VscTrash />
          </button>
        </div>
      </div>
      <label className="search-box file-search">
        <VscSearch className="search-icon" />
        <input value={filter} onChange={event => onFilterChange(event.target.value)} placeholder="Filter files..." />
        <span className="kbd-hint">⌘ K</span>
      </label>
      <div className="file-tree">
        {loading ? <div className="muted">Loading</div> : tree.map(node => (
          <FileTreeNode
            key={node.path}
            node={node}
            depth={0}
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
  depth,
  selectedFile,
  onOpen,
  onDelete,
}: {
  node: FileNode
  depth: number
  selectedFile?: string
  onOpen(path: string, options?: { pinned?: boolean }): void
  onDelete(path: string): void
}) {
  const [open, setOpen] = useState(true)
  const rowStyle = { '--tree-indent': `${depth * 12}px` } as CSSProperties
  if (node.isDirectory) {
    return (
      <div className="tree-group">
        <div className="tree-row-wrap" style={rowStyle}>
          <button className="tree-row tree-directory" onClick={() => setOpen(prev => !prev)}>
            <VscChevronRight className={open ? 'chevron open' : 'chevron'} />
            <FolderIcon name={node.name} open={open} />
            <span className="tree-label">{node.name}</span>
          </button>
          <button className="tree-row-action" onClick={() => onDelete(node.path)} title={`Delete ${node.name}`}>
            <VscTrash />
          </button>
        </div>
        {open && <div className="tree-children">
          {(node.children ?? []).map(child => (
            <FileTreeNode
              key={child.path}
              node={child}
              depth={depth + 1}
              selectedFile={selectedFile}
              onOpen={onOpen}
              onDelete={onDelete}
            />
          ))}
        </div>}
      </div>
    )
  }
  return (
    <div className={selectedFile === node.path ? 'tree-row-wrap selected' : 'tree-row-wrap'} style={rowStyle}>
      <button
        className="tree-row tree-file"
        onClick={() => onOpen(node.path)}
        onDoubleClick={() => onOpen(node.path, { pinned: true })}
      >
        <FileIcon path={node.path} />
        <span className="tree-label tree-file-name">{node.name}</span>
      </button>
      <button className="tree-row-action" onClick={() => onDelete(node.path)} title={`Delete ${node.name}`}>
        <VscTrash />
      </button>
    </div>
  )
}

function FolderIcon({ name, open }: { name: string; open: boolean }) {
  const Icon = open ? VscFolderOpened : VscFolder
  return <Icon className={`tree-icon folder-icon ${folderIconClass(name)}`} aria-hidden="true" />
}

export function FileIcon({ path }: { path: string }) {
  const { Icon, className } = fileIcon(path)
  return <Icon className={`tree-icon ${className}`} aria-hidden="true" />
}

function fileIcon(path: string): { Icon: IconType; className: string } {
  const name = fileName(path)
  const ext = fileExtension(name)

  if (name === '.gitignore' || name === '.gitattributes') return { Icon: SiGit, className: 'file-icon-git' }
  if (name.startsWith('.env')) return { Icon: VscSettingsGear, className: 'file-icon-env' }
  if (name === 'package.json') return { Icon: SiNpm, className: 'file-icon-npm' }
  if (name === 'pnpm-lock.yaml' || name === 'pnpm-workspace.yaml') return { Icon: SiPnpm, className: 'file-icon-pnpm' }
  if (name.startsWith('vite.config.')) return { Icon: SiVite, className: 'file-icon-vite' }
  if (name.startsWith('vitest.config.')) return { Icon: SiVitest, className: 'file-icon-vitest' }
  if (name.startsWith('tsconfig')) return { Icon: SiTypescript, className: 'file-icon-typescript' }

  switch (ext) {
    case 'vue':
      return { Icon: SiVuedotjs, className: 'file-icon-vue' }
    case 'ts':
    case 'tsx':
      return { Icon: SiTypescript, className: 'file-icon-typescript' }
    case 'js':
    case 'jsx':
    case 'mjs':
    case 'cjs':
      return { Icon: SiJavascript, className: 'file-icon-javascript' }
    case 'json':
      return { Icon: SiJson, className: 'file-icon-json' }
    case 'html':
    case 'htm':
      return { Icon: SiHtml5, className: 'file-icon-html' }
    case 'css':
      return { Icon: SiCss, className: 'file-icon-css' }
    case 'md':
    case 'mdx':
      return { Icon: SiMarkdown, className: 'file-icon-markdown' }
    case 'yaml':
    case 'yml':
      return { Icon: SiYaml, className: 'file-icon-yaml' }
    case 'pdf':
      return { Icon: VscFilePdf, className: 'file-icon-pdf' }
    case 'png':
    case 'jpg':
    case 'jpeg':
    case 'gif':
    case 'webp':
    case 'svg':
      return { Icon: VscFileMedia, className: 'file-icon-media' }
    case 'zip':
    case 'gz':
    case 'tgz':
    case 'rar':
    case '7z':
      return { Icon: VscFileZip, className: 'file-icon-archive' }
    case 'wasm':
    case 'bin':
      return { Icon: VscFileBinary, className: 'file-icon-binary' }
    case 'txt':
      return { Icon: VscSymbolFile, className: 'file-icon-text' }
    default:
      return codeLikeExtensions.has(ext)
        ? { Icon: VscFileCode, className: 'file-icon-code' }
        : { Icon: VscFile, className: 'file-icon-default' }
  }
}

function fileName(path: string): string {
  return path.split('/').filter(Boolean).at(-1)?.toLowerCase() ?? path.toLowerCase()
}

function fileExtension(name: string): string {
  const index = name.lastIndexOf('.')
  return index <= 0 ? '' : name.slice(index + 1)
}

function folderIconClass(name: string): string {
  switch (name.toLowerCase()) {
    case 'src':
    case 'source':
      return 'folder-icon-source'
    case 'components':
    case 'ui':
      return 'folder-icon-ui'
    case 'apps':
      return 'folder-icon-app'
    case 'packages':
      return 'folder-icon-package'
    case 'dist':
    case 'build':
      return 'folder-icon-build'
    case 'node_modules':
      return 'folder-icon-node'
    case 'test':
    case 'tests':
    case '__tests__':
      return 'folder-icon-test'
    case 'logs':
      return 'folder-icon-log'
    default:
      return 'folder-icon-default'
  }
}

const codeLikeExtensions = new Set([
  'c',
  'cpp',
  'cs',
  'go',
  'java',
  'kt',
  'php',
  'py',
  'rb',
  'rs',
  'sh',
  'sql',
])
