/* @vitest-environment jsdom */
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ReactPageRuntimeView } from './runtime';
import { createReactPageTemplate } from './react-page-template';

const externalDepsMock = vi.hoisted(() => ({
  loadReactPageExternalDependency: vi.fn(),
  loadReactPageExternalModules: vi.fn(),
  readReactPageExternalConfig: vi.fn(() => ({})),
}));

vi.mock('./react-page-external-deps', async (importOriginal) => {
  const actual =
    await importOriginal<typeof import('./react-page-external-deps')>();
  return {
    ...actual,
    loadReactPageExternalDependency: externalDepsMock.loadReactPageExternalDependency,
    loadReactPageExternalModules: externalDepsMock.loadReactPageExternalModules,
    readReactPageExternalConfig: externalDepsMock.readReactPageExternalConfig,
  };
});

beforeEach(() => {
  externalDepsMock.loadReactPageExternalDependency.mockReset();
  externalDepsMock.loadReactPageExternalModules.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReset();
  externalDepsMock.readReactPageExternalConfig.mockReturnValue({});
});

afterEach(() => {
  cleanup();
});

describe('ReactPageRuntimeView', () => {
  it('renders the default TSX template as a React component', async () => {
    render(
      <ReactPageRuntimeView
        source={createReactPageTemplate('Runtime Demo')}
        fileName="runtime-demo.page.tsx"
        pageId="runtime-demo"
        appId="app-1"
      />,
    );

    expect(await screen.findByText('Runtime Demo')).toBeTruthy();
    expect(screen.getByText(/Count:\s*0/)).toBeTruthy();
  });

  it('shows compiler diagnostics for invalid TSX source', async () => {
    render(
      <ReactPageRuntimeView
        source="export default function Page() { return <main>; }"
        fileName="broken.page.tsx"
      />,
    );

    await waitFor(() => {
      expect(screen.getAllByText(/expected|JSX|compile/i).length).toBeGreaterThan(0);
    });
  });

  it('provides assetUrl and apiPrefix in the locode runtime context', async () => {
    render(
      <ReactPageRuntimeView
        source={`type ReactPageProps = {
  React: typeof import('react');
  antd: typeof import('antd');
  icons: typeof import('lucide-react');
  locode: {
    apiPrefix?: string;
    assetUrl: (fileId: string, mode?: 'preview' | 'download') => string;
  };
};

export default function Page({ React, locode }: ReactPageProps) {
  return (
    <main>
      <span>{locode.apiPrefix}</span>
      <img alt="asset" src={locode.assetUrl('asset 1')} />
      <a href={locode.assetUrl('asset 1', 'download')}>download</a>
    </main>
  );
}`}
        fileName="asset-url.page.tsx"
      />,
    );

    expect(await screen.findByText('/apis/locode')).toBeTruthy();
    expect(screen.getByAltText('asset').getAttribute('src')).toBe(
      '/apis/locode/file/download/preview/asset%201',
    );
    expect(screen.getByText('download').getAttribute('href')).toBe(
      '/apis/locode/file/download/file/asset%201',
    );
  });

  it('renders top-level helper components that contain JSX', async () => {
    render(
      <ReactPageRuntimeView
        source={`function Panel() {
  return <section>Helper JSX rendered</section>;
}

export default function Page() {
  return <Panel />;
}`}
        fileName="helper-jsx.page.tsx"
      />,
    );

    expect(await screen.findByText('Helper JSX rendered')).toBeTruthy();
  });

  it('renders JSX imported from relative React Page modules', async () => {
    render(
      <ReactPageRuntimeView
        source={`import { Panel } from './components/Panel';

export default function Page() {
  return <Panel />;
}`}
        fileName="multi-file.page.tsx"
        modules={{
          './components/Panel.tsx': `export function Panel() {
  return <section>模块 JSX 已渲染</section>;
}`,
        }}
      />,
    );

    expect(await screen.findByText('模块 JSX 已渲染')).toBeTruthy();
  });

  it('shows an external dependency loading state', async () => {
    externalDepsMock.loadReactPageExternalModules.mockReturnValue(new Promise(() => undefined));

    render(
      <ReactPageRuntimeView
        source={`import dayjs from 'dayjs';

export default function Page() {
  return <main>{dayjs().format('YYYY')}</main>;
}`}
        fileName="external.page.tsx"
      />,
    );

    expect(await screen.findByText('正在加载 React Page 外部依赖...')).toBeTruthy();
  });
});
