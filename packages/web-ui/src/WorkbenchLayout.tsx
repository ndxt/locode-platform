import type { CSSProperties, ReactNode, RefObject } from 'react'
import {
  Bot,
  FileCode2,
  GitBranch,
  HelpCircle,
  Play,
  Sparkles,
  UserCircle,
} from 'lucide-react'
import type { ActivityPane, WebUiEventBus } from './protocol.js'

export interface WorkbenchLayoutProps {
  layoutRef: RefObject<HTMLElement | null>
  layoutStyle: CSSProperties
  resizingPane?: 'sidebar' | 'chat'
  activeActivity: ActivityPane
  fileSidebar: ReactNode
  skillSidebar: ReactNode
  instructionsSidebar: ReactNode
  editorPane: ReactNode
  chatPanel: ReactNode
  bus: WebUiEventBus
}

export function WorkbenchLayout({
  layoutRef,
  layoutStyle,
  resizingPane,
  activeActivity,
  fileSidebar,
  skillSidebar,
  instructionsSidebar,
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
      <ActivityRail activeActivity={activeActivity} bus={bus} />
      {activeActivity === 'skills'
        ? skillSidebar
        : activeActivity === 'instructions'
          ? instructionsSidebar
          : fileSidebar}
      <div
        aria-label="Resize sidebar"
        className={resizingPane === 'sidebar' ? 'resize-handle active' : 'resize-handle'}
        onPointerDown={event => bus.publish({ type: 'layout.resize.start', pane: 'sidebar', event })}
        role="separator"
        title="Drag to resize sidebar"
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

export function ActivityRail({
  activeActivity = 'files',
  bus,
}: {
  activeActivity?: ActivityPane
  bus?: WebUiEventBus
}) {
  return (
    <nav className="activity-rail" aria-label="Workspace navigation">
      <div className="rail-group">
        <button
          aria-pressed={activeActivity === 'files'}
          className={activeActivity === 'files' ? 'rail-button active' : 'rail-button'}
          onClick={() => bus?.publish({ type: 'activity.select', activity: 'files' })}
          title="Files"
          type="button"
        >
          <FileCode2 size={20} />
        </button>
        <button
          aria-pressed={activeActivity === 'skills'}
          className={activeActivity === 'skills' ? 'rail-button active' : 'rail-button'}
          onClick={() => bus?.publish({ type: 'activity.select', activity: 'skills' })}
          title="Skills"
          type="button"
        >
          <Sparkles size={20} />
        </button>
        <button
          aria-pressed={activeActivity === 'instructions'}
          className={activeActivity === 'instructions' ? 'rail-button active' : 'rail-button'}
          onClick={() => bus?.publish({ type: 'activity.select', activity: 'instructions' })}
          title="AGENTS.md"
          type="button"
        >
          <Bot size={20} />
        </button>
        <button className="rail-button" title="Source control" type="button">
          <GitBranch size={20} />
        </button>
        <button className="rail-button" title="Run" type="button">
          <Play size={20} />
        </button>
        <button className="rail-button" title="Help" type="button">
          <HelpCircle size={20} />
        </button>
      </div>
      <button className="rail-button" title="Status" type="button">
        <UserCircle size={20} />
      </button>
    </nav>
  )
}
