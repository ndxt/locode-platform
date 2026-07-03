import { describe, expect, it } from 'vitest';
import { compileReactPageSource } from './react-page-compiler';
import { createReactPageTemplate } from './react-page-template';
import {
  applyReactPageJsxChildrenPatch,
  applyReactPageJsxEventsPatch,
  applyReactPageJsxPropsPatch,
  findReactPageJsxNode,
  flattenReactPageJsxOutline,
  instrumentReactPageSourceForPreview,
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

  it('does not replace nested JSX children from the props inspector', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const card = flattenReactPageJsxOutline(parsed.outline).find((node) => node.tagName === 'Card');

    const result = applyReactPageJsxChildrenPatch(source, parsed.outline, card?.id, 'oops');

    expect(result.changed).toBe(false);
    expect(result.reason).toBe('Selected JSX element contains nested JSX children.');
    expect(result.source).toBe(source);
  });

  it('instruments JSX nodes for editor preview without changing persisted source', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);

    const result = instrumentReactPageSourceForPreview(source, parsed.outline);

    expect(source).not.toContain('data-shenbi-node-id');
    expect(result.changed).toBe(true);
    expect(result.source).toContain('data-shenbi-node-id="0"');
    expect(result.source).toContain('data-shenbi-component-type="Card"');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });

  it('does not duplicate existing editor node id attributes during instrumentation', () => {
    const source = `export default function Page() {
  return <main data-shenbi-node-id="custom"><button>OK</button></main>;
}`;
    const parsed = parseReactPageJsx(source);

    const result = instrumentReactPageSourceForPreview(source, parsed.outline);

    expect(result.source.match(/data-shenbi-node-id=/g)).toHaveLength(2);
    expect(result.source).toContain(
      '<main data-shenbi-node-id="custom" data-shenbi-component-type="main">',
    );
    expect(result.source).toContain('<button data-shenbi-node-id="0.0"');
  });

  it('patches JSX event attributes as source expressions', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const button = flattenReactPageJsxOutline(parsed.outline).find(
      (node) => node.tagName === 'Button',
    );

    const result = applyReactPageJsxEventsPatch(source, parsed.outline, button?.id, {
      onClick: '() => setCount(count + 2)',
    });

    expect(result.changed).toBe(true);
    expect(result.source).toContain('onClick={() => setCount(count + 2)}');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });

  it('removes JSX event attributes when the event expression is blank', () => {
    const source = createReactPageTemplate('Demo');
    const parsed = parseReactPageJsx(source);
    const button = flattenReactPageJsxOutline(parsed.outline).find(
      (node) => node.tagName === 'Button',
    );

    const result = applyReactPageJsxEventsPatch(source, parsed.outline, button?.id, {
      onClick: '',
    });

    expect(result.changed).toBe(true);
    expect(result.source).not.toContain('onClick={() => setCount(count + 1)}');
    expect(result.source).toContain('onClick={() => void loadRows()}');
    expect(compileReactPageSource(result.source, { fileName: 'demo.page.tsx' }).ok).toBe(true);
  });
});
