import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
import { AgentEngineSelector } from '../packages/web-ui/src/chat/AgentEngineSelector.js';

const engineOptions = [
  {
    id: 'claude' as const,
    label: 'ShenBi Max',
    description: 'Claude',
  },
  {
    id: 'pi' as const,
    label: 'ShenBi Mini',
    description: 'Pi',
  },
];

describe('AgentEngineSelector', () => {
  it('renders both engines and selects Pi', () => {
    const html = renderToStaticMarkup(
      createElement(AgentEngineSelector, {
        value: 'pi',
        options: engineOptions,
        disabled: false,
        onChange: vi.fn(),
      }),
    );

    expect(html).toContain('ShenBi Max');
    expect(html).toContain('ShenBi Mini');
    expect(html).toContain('<option value="pi" selected="">');
  });

  it('disables engine switching while the host is busy', () => {
    const html = renderToStaticMarkup(
      createElement(AgentEngineSelector, {
        value: 'claude',
        options: engineOptions,
        disabled: true,
        onChange: vi.fn(),
      }),
    );

    expect(html).toContain('<select disabled="">');
  });
});
