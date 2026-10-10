import { createElement } from 'react';
import { render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { Container } from './container';
import { NodeRenderer, ShenbiContext } from '../node-renderer';
import { createMockRuntime } from '../../__mocks__/runtime';
import { createMockResolver } from '../../__mocks__/resolver';
import type { CompiledNode } from '../../types/contracts';

const field = (name: string) => (
  <div className="ant-form-item ant-form-css-var" data-testid={name}>
    <div className="ant-row">
      <div className="ant-form-item-label" data-testid={`${name}-label`}>
        <label>{name}</label>
      </div>
    </div>
  </div>
);

describe('Container query layout', () => {
  const formDefaults = document.createElement('style');
  beforeAll(() => {
    formDefaults.textContent = `
      .ant-form-item { margin-bottom: 24px; margin-inline-end: 16px; }
      .ant-form-css-var { --ant-form-vertical-label-padding: 0 0 8px; }
      .ant-form-item .ant-form-item-label { padding: 0 0 8px; }
    `;
    document.head.prepend(formDefaults);
  });
  afterAll(() => formDefaults.remove());

  it.each(['design', 'runtime'] as const)(
    'renders the explicit query variant through the shared %s renderer',
    (mode) => {
      const node: CompiledNode = {
        id: 'query-container',
        componentType: 'Container',
        Component: Container,
        staticProps: { variant: 'query', 'data-testid': 'shared-query' },
        dynamicProps: {},
        allDeps: [],
      };
      render(
        createElement(
          ShenbiContext,
          { value: { mode, runtime: createMockRuntime(), resolver: createMockResolver() } },
          createElement(NodeRenderer, { node }),
        ),
      );
      const query = screen.getByTestId('shared-query');
      expect(getComputedStyle(query).display).toBe('grid');
      expect(query.getAttribute('data-shenbi-node-id')).toBe('query-container');
    },
  );

  it('preserves the original flex layout unless query is explicitly selected', () => {
    render(
      <>
        <Container data-testid="default" />
        <Container
          variant="default"
          data-testid="custom"
          direction="row"
          gap={16}
          wrap="wrap"
          style={{ alignItems: 'center' }}
        />
      </>,
    );
    const plain = screen.getByTestId('default');
    expect(plain.style.display).toBe('flex');
    expect(plain.style.flexDirection).toBe('column');
    const custom = screen.getByTestId('custom');
    expect(custom.style.flexDirection).toBe('row');
    expect(custom.style.gap).toBe('16px');
    expect(custom.style.flexWrap).toBe('wrap');
    expect(custom.style.alignItems).toBe('center');
    expect(custom.hasAttribute('variant')).toBe(false);
  });

  it('scopes compact labels and item spacing to query fields, including column wrappers', () => {
    render(
      <>
        <Container variant="query" data-testid="query" className="custom-query">
          {field('direct')}
          <Container data-testid="column">{field('nested')}</Container>
          <div data-testid="actions" style={{ gridColumn: 'span 2', justifySelf: 'start' }}>
            <button>查询</button>
            <button>重置</button>
            <button>导出</button>
          </div>
        </Container>
        <Container>{field('ordinary')}</Container>
      </>,
    );
    const query = screen.getByTestId('query');
    const layout = getComputedStyle(query);
    expect(layout.display).toBe('grid');
    expect(layout.gridTemplateColumns).toBe('repeat(auto-fit, minmax(220px, 1fr))');
    expect(layout.gap).toBe('8px 12px');
    expect(query.classList.contains('custom-query')).toBe(true);
    expect(query.hasAttribute('variant')).toBe(false);
    expect(getComputedStyle(screen.getByTestId('column')).minWidth).toBe('0');
    for (const name of ['direct', 'nested']) {
      const itemStyle = getComputedStyle(screen.getByTestId(name));
      expect(itemStyle.marginBottom).toBe('0px');
      expect(itemStyle.marginInlineEnd).toBe('0');
      expect(itemStyle.getPropertyValue('--ant-form-vertical-label-padding')).toBe('0');
      expect(getComputedStyle(screen.getByTestId(`${name}-label`)).padding).toBe('0px');
    }
    const ordinary = getComputedStyle(screen.getByTestId('ordinary'));
    expect(ordinary.marginBottom).toBe('24px');
    expect(ordinary.getPropertyValue('--ant-form-vertical-label-padding')).toBe('0 0 8px');
    expect(getComputedStyle(screen.getByTestId('ordinary-label')).paddingBottom).toBe('8px');
    expect(screen.getByTestId('actions').style.gridColumn).toBe('span 2');
  });
});
