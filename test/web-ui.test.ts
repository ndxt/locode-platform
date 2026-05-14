import React from 'react'
import { renderToString } from 'react-dom/server'
import { describe, expect, it, vi } from 'vitest'
import {
  ChatPanel,
  createTimelineState,
  createWebUiEventBus,
  FileSidebar,
  flattenFileTree,
  reduceTimelineStateEvent,
  timelineItemsFromState,
  type FileNode,
  type WebUiEvent,
} from '../packages/web-ui/src/index.js'

describe('web-ui event bus', () => {
  it('publishes and unsubscribes events', () => {
    const bus = createWebUiEventBus()
    const listener = vi.fn()
    const unsubscribe = bus.subscribe(listener)

    bus.publish({ type: 'chat.send' })
    unsubscribe()
    bus.publish({ type: 'chat.stop' })

    expect(listener).toHaveBeenCalledTimes(1)
    expect(listener).toHaveBeenCalledWith({ type: 'chat.send' } satisfies WebUiEvent)
  })
})

describe('web-ui timeline state helpers', () => {
  it('keeps a normalized state API for timeline updates', () => {
    let state = createTimelineState()
    state = reduceTimelineStateEvent(state, { type: 'assistant_text_delta', messageId: 'm1', text: 'hel' }, 1)
    state = reduceTimelineStateEvent(state, { type: 'assistant_text_delta', messageId: 'm1', text: 'lo' }, 2)

    expect(state.order).toEqual(['assistant_m1'])
    expect(state.byId.assistant_m1).toMatchObject({ type: 'assistant', text: 'hello' })
    expect(timelineItemsFromState(state)).toHaveLength(1)
  })
})

describe('web-ui file tree flattening', () => {
  const tree: FileNode[] = [
    {
      name: 'src',
      path: '/workspace/src',
      isFile: false,
      isDirectory: true,
      children: [
        { name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false },
        { name: 'README.md', path: '/workspace/src/README.md', isFile: true, isDirectory: false },
      ],
    },
    { name: 'package.json', path: '/workspace/package.json', isFile: true, isDirectory: false },
  ]

  it('flattens expanded and filtered rows', () => {
    expect(flattenFileTree(tree, new Set(['/workspace/src']), '').map(row => row.node.path)).toEqual([
      '/workspace/src',
      '/workspace/src/app.ts',
      '/workspace/src/README.md',
      '/workspace/package.json',
    ])
    expect(flattenFileTree(tree, new Set(), 'read').map(row => row.node.path)).toEqual([
      '/workspace/src',
      '/workspace/src/README.md',
    ])
  })
})

describe('web-ui components', () => {
  it('renders ChatPanel and FileSidebar without app-private imports', () => {
    const bus = createWebUiEventBus()
    const chat = renderToString(React.createElement(ChatPanel, {
      bus,
      snapshot: {
        items: [],
        rawEvents: [],
        running: false,
        hostStatus: 'ready',
        modelOptions: {
          defaultProvider: 'openai',
          defaultModel: 'gpt-test',
          providers: [{ provider: 'openai', models: ['gpt-test'], defaultModel: 'gpt-test' }],
        },
        modelSelection: { provider: 'openai', model: 'gpt-test' },
        modelSelectorFocusToken: 0,
        prompt: '',
        attachments: [],
        atSuggestions: [],
        commandSuggestions: [],
        statusItems: [],
        canSend: false,
        canClearSessionHistory: true,
      },
    }))
    const files = renderToString(React.createElement(FileSidebar, {
      bus,
      snapshot: {
        tree: [],
        filter: '',
        loading: false,
        canClear: false,
      },
    }))

    expect(chat).toContain('Conversation')
    expect(files).toContain('Files')
  })
})
