import { describe, expect, it } from 'vitest';
import {
  buildReactPageDraftPageDefinition,
  extractReactPageProjectFromDraft,
  extractReactPageSourceFromDraft,
} from './react-page-draft';

describe('react-page-draft', () => {
  it('preserves parameter contracts and runtime configuration during source edits', () => {
    const previous = {
      description: 'Details',
      paramsSchema: { recordId: { kind: 'string', required: true } },
      config: { externalDependencies: ['example'] },
    };
    expect(
      buildReactPageDraftPageDefinition('new source', { pageDefinition: previous }),
    ).toMatchObject({ ...previous, config: { ...previous.config, source: 'new source' } });
  });
  it('builds and extracts a multi-file React Page project draft', () => {
    const source = `import { Panel } from './Panel';
export default function Page() {
  return <Panel />;
}`;
    const modules = {
      './Panel.tsx': `export function Panel() {
  return <section>模块</section>;
}`,
    };

    const pageDefinition = buildReactPageDraftPageDefinition(source, {
      entry: 'index.page.tsx',
      modules,
    });
    const draft = { pageDefinition };

    expect(extractReactPageSourceFromDraft(draft)).toBe(source);
    expect(extractReactPageProjectFromDraft(draft)).toEqual({
      source,
      entryFileName: 'index.page.tsx',
      modules,
    });
    expect(pageDefinition).toMatchObject({
      config: {
        type: 'react-page',
        version: 2,
        entry: 'index.page.tsx',
        modules,
      },
    });
  });

  it('keeps version 1 React Page source drafts compatible', () => {
    const source = 'export default function Page() { return <main />; }';

    expect(
      extractReactPageProjectFromDraft({
        pageDefinition: {
          config: {
            type: 'react-page',
            version: 1,
            source,
          },
        },
      }),
    ).toEqual({
      source,
      entryFileName: 'react-page.page.tsx',
      modules: {},
    });
  });
});
