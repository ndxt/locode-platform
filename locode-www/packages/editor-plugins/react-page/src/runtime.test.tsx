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
