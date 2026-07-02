import { describe, expect, it } from 'vitest';
import { compileReactPageSource } from './react-page-compiler';
import { createScDatavReactPageTemplate } from './react-page-template';

describe('react-page-template', () => {
  it('creates a sc-datav demo1 host-module page template', () => {
    expect(createScDatavReactPageTemplate('demo1')).toContain(
      "import { ScDatavDemo1 } from '@shenbi/react-page-sc-datav';",
    );
    expect(createScDatavReactPageTemplate('demo1')).toContain('<ScDatavDemo1 />');
  });

  it('creates a sc-datav demo2 host-module page template', () => {
    expect(createScDatavReactPageTemplate('demo2')).toContain(
      "import { ScDatavDemo2 } from '@shenbi/react-page-sc-datav';",
    );
    expect(createScDatavReactPageTemplate('demo2')).toContain('<ScDatavDemo2 />');
  });

  it('compiles sc-datav templates with host module injection', () => {
    const modules = {
      '@shenbi/react-page-sc-datav': {
        __esModule: true,
        ScDatavDemo1: () => null,
        ScDatavDemo2: () => null,
      },
    };

    expect(
      compileReactPageSource(createScDatavReactPageTemplate('demo1'), {
        fileName: 'sc-datav-demo1.page.tsx',
        modules,
      }).ok,
    ).toBe(true);
    expect(
      compileReactPageSource(createScDatavReactPageTemplate('demo2'), {
        fileName: 'sc-datav-demo2.page.tsx',
        modules,
      }).ok,
    ).toBe(true);
  });
});
