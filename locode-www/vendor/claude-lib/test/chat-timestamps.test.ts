import { describe, expect, it, vi, afterEach } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MessageMeta } from '../packages/web-ui/src/chat/timelineRenderUtils.js';
import { reduceTimelineEvent } from '../packages/web-ui/src/chat/timelineReducer.js';
import { transcriptToTimelineItems } from '../packages/web-ui/src/chat/transcriptTimeline.js';

afterEach(() => vi.useRealTimers());
describe('chat timestamps', () => {
  it('keeps streaming and restored assistant timestamps identical', () => {
    const createdAt = 1700000000000;
    let items = reduceTimelineEvent(
      [],
      { type: 'assistant_text_delta', messageId: 'a', text: 'one', createdAt },
      createdAt + 1000,
    );
    items = reduceTimelineEvent(
      items,
      { type: 'assistant_text_delta', messageId: 'a', text: 'two', createdAt },
      createdAt + 2000,
    );
    items = reduceTimelineEvent(
      items,
      { type: 'assistant_message', messageId: 'a', text: 'onetwo', createdAt },
      createdAt + 3000,
    );
    const restored = transcriptToTimelineItems([
      { id: 'a', role: 'assistant', content: 'onetwo', createdAt },
    ]);
    expect(items[0]?.createdAt).toBe(createdAt);
    expect(restored[0]?.createdAt).toBe(createdAt);
  });
  it('preserves real transcript times and hides legacy unknown times', () => {
    const createdAt = new Date(2026, 8, 18, 10, 22, 33).getTime();
    const transcript = JSON.parse(
      JSON.stringify([
        { id: 'new', role: 'user', content: 'hello', createdAt },
        { id: 'old', role: 'assistant', content: 'legacy' },
      ]),
    );
    const items = transcriptToTimelineItems(transcript);
    expect(items[0]?.createdAt).toBe(createdAt);
    expect(items[1]?.createdAt).toBe(0);
    expect(renderToStaticMarkup(createElement(MessageMeta, { createdAt: 0 }))).toBe('');
  });
  it('shows seconds, dates for older days, and a full hover timestamp', () => {
    vi.useFakeTimers();
    const now = new Date(2026, 8, 18, 10, 22, 33);
    vi.setSystemTime(now);
    const html = renderToStaticMarkup(createElement(MessageMeta, { createdAt: now.getTime() }));
    expect(html).toContain('10:22:33');
    expect(html.toLowerCase()).toContain('datetime=');
    expect(html).toContain('title=');
    expect(
      renderToStaticMarkup(createElement(MessageMeta, { createdAt: now.getTime() - 86400000 })),
    ).toContain('2026');
  });
});
