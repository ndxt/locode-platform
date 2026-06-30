import { describe, expect, it } from 'vitest';
import { compileReactPageSource } from './react-page-compiler';
import { createReactPageTemplate } from './react-page-template';
import {
  applyReactPageJsxChildrenPatch,
  applyReactPageJsxPropsPatch,
  findReactPageJsxNode,
  flattenReactPageJsxOutline,
  parseReactPageJsx,
} from './react-page-jsx';

describe('react-page-jsx', () => {
  it('parses the default template JSX outline', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const flat = flattenReactPageJsxOutline(parsed.outline);

    expect(flat.map((node) => node.tagName)).toEqual([
      'main',
      'Card',
      'Typography.Text',
      'div',
      'Button',
    ]);
    expect(flat.find((node) => node.tagName === 'Card')?.props.title).toBe('Demo');
  });

  it('patches selected JSX props and keeps source compilable', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const card = flattenReactPageJsxOutline(parsed.outline).find((node) => node.tagName === 'Card');

    const result = applyReactPageJsxPropsPatch(source, parsed.outline, card?.id, {
      title: '新标题',
    });

    expect(result.changed).toBe(true);
    expect(result.source).toContain('<Card title="新标题">');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });

  it('patches style object props', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const main = findReactPageJsxNode(parsed.outline, '0');

    const result = applyReactPageJsxPropsPatch(source, parsed.outline, main?.id, {
      style: { padding: 32, background: '#fff' },
    });

    expect(result.changed).toBe(true);
    expect(result.source).toContain('style={{"padding":32,"background":"#fff"}}');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });

  it('patches text children', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const button = flattenReactPageJsxOutline(parsed.outline).find(
      (node) => node.tagName === 'Button',
    );

    const result = applyReactPageJsxChildrenPatch(source, parsed.outline, button?.id, '提交');

    expect(result.changed).toBe(true);
    expect(result.source).toContain('>提交</Button>');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });
});
