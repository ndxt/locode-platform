import type { CSSProperties, ReactNode, RefObject } from 'react'
import {
  Bot,
  FileCode2,
  GitBranch,
  HelpCircle,
  Play,
  UserCircle,
} from 'lucide-react'
import type { WebUiEventBus } from './protocol.js'

export interface WorkbenchLayoutProps {
  layoutRef: RefObject<HTMLElement | null>
  layoutStyle: CSSProperties
  resizingPane?: 'sidebar' | 'chat'
  fileSidebar: ReactNode
  editorPane: ReactNode
  chatPanel: ReactNode
  bus: WebUiEventBus
}

export function WorkbenchLayout({
  layoutRef,
  layoutStyle,
  resizingPane,
  fileSidebar,
  editorPane,
  chatPanel,
  bus,
}: WorkbenchLayoutProps) {
  return (
    <main
      ref={layoutRef}
      className={resizingPane ? 'workspace-layout resizing' : 'workspace-layout'}
      style={layoutStyle}
    >
      <ActivityRail />
      {fileSidebar}
      <div
        aria-label="Resize files sidebar"
        className={resizingPane === 'sidebar' ? 'resize-handle active' : 'resize-handle'}
        onPointerDown={event => bus.publish({ type: 'layout.resize.start', pane: 'sidebar', event })}
        role="separator"
        title="Drag to resize files sidebar"
      />
      {editorPane}
      <div
        aria-label="Resize conversation sidebar"
        className={resizingPane === 'chat' ? 'resize-handle active' : 'resize-handle'}
        onPointerDown={event => bus.publish({ type: 'layout.resize.start', pane: 'chat', event })}
        role="separator"
        title="Drag to resize conversation sidebar"
      />
      {chatPanel}
    </main>
  )
}

export function ActivityRail() {
  return (
    <nav className="activity-rail" aria-label="Workspace navigation">
      <div className="rail-group">
        <button className="rail-button active" title="Files">
          <FileCode2 size={20} />
        </button>
        <button className="rail-button" title="Source control">
          <GitBranch size={20} />
        </button>
        <button className="rail-button" title="Run">
          <Play size={20} />
        </button>
        <button className="rail-button" title="Agents">
          <Bot size={20} />
        </button>
        <button className="rail-button" title="Help">
          <HelpCircle size={20} />
        </button>
      </div>
      <button className="rail-button" title="Status">
        <UserCircle size={20} />
      </button>
    </nav>
  )
}
