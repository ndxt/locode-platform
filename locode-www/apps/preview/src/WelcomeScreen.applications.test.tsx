import { fireEvent, render, screen, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { WelcomeScreen } from './WelcomeScreen';

vi.mock('@shenbi/i18n', () => ({
  useTranslation: () => ({ t: (key: string) => key }),
}));

vi.mock('./project-registry', () => ({
  loadProjectList: vi.fn(async () => []),
  upsertProjectInList: vi.fn(async () => undefined),
}));

describe('native application picker', () => {
  const application = {
    id: 'application-1',
    applicationId: 'application-1',
    vfsProjectId: 'application-1',
    projectName: 'Authorized Application',
    lastOpenedAt: 0,
    source: 'backend' as const,
    syncStatus: 'cloud' as const,
    hasLocalRecord: false,
    hasBackendRecord: true,
  };

  it('shows authorized applications without the project action cards or creation wizard', () => {
    const onSelectProject = vi.fn();

    render(
      <WelcomeScreen
        allowCreateProject={false}
        initialMode="new"
        projects={[]}
        tenantApplications={[application]}
        onSelectProject={onSelectProject}
      />,
    );

    expect(screen.queryByText('welcome.newProject')).not.toBeInTheDocument();
    expect(screen.queryByText('welcome.open')).not.toBeInTheDocument();
    expect(screen.queryByText('welcome.cloneRepository')).not.toBeInTheDocument();
    expect(screen.queryByText('welcome.subtitle')).not.toBeInTheDocument();
    expect(screen.getByRole('dialog', { name: 'welcome.selectApplication' })).toBeInTheDocument();

    fireEvent.click(screen.getByText('Authorized Application'));
    expect(onSelectProject).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-1' }),
    );
  });

  it('presents the same paged applications, tenant selector and recent projects directly in the page', () => {
    const onSelectProject = vi.fn();
    const onSelectTenant = vi.fn();
    const applications = Array.from({ length: 7 }, (_, index) => ({
      ...application,
      id: `app-${index}`,
      applicationId: `app-${index}`,
      projectName: `App ${index}`,
    }));
    render(
      <WelcomeScreen
        presentation="page"
        allowCreateProject={false}
        projects={[application]}
        tenantApplications={applications}
        tenantOptions={[
          { topUnit: 'a', raw: {} },
          { topUnit: 'b', raw: {} },
        ]}
        selectedTopUnit="a"
        onSelectTenant={onSelectTenant}
        onSelectProject={onSelectProject}
      />,
    );

    const page = within(screen.getByRole('main', { name: 'welcome.selectApplication' }));
    expect(document.title).toBe('welcome.selectApplication');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(page.queryByRole('button', { name: 'welcome.close' })).not.toBeInTheDocument();
    expect(page.getByRole('button', { name: /App 0/ })).toBeInTheDocument();
    expect(page.queryByRole('button', { name: /App 6/ })).not.toBeInTheDocument();
    fireEvent.click(page.getByRole('button', { name: 'welcome.nextPage' }));
    fireEvent.click(page.getByRole('button', { name: /App 6/ }));
    expect(onSelectProject).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'app-6' }),
    );
    fireEvent.change(page.getByRole('combobox'), { target: { value: 'b' } });
    expect(onSelectTenant).toHaveBeenCalledWith('b');
    fireEvent.click(page.getByRole('button', { name: /Authorized Application/ }));
    expect(onSelectProject).toHaveBeenCalledWith(
      expect.objectContaining({ applicationId: 'application-1' }),
    );
  });

  it('keeps local project creation in the standalone development preview', () => {
    render(<WelcomeScreen projects={[]} onSelectProject={vi.fn()} />);

    fireEvent.click(screen.getByText('welcome.newProject'));
    expect(screen.getByText('welcome.templates.blank')).toBeInTheDocument();
    expect(screen.queryByText('welcome.cloneRepository')).not.toBeInTheDocument();
  });

  it.each(['page', 'dialog'] as const)(
    'hides unavailable recent applications in the %s picker',
    (presentation) => {
      const onSelectProject = vi.fn();
      const recent = {
        ...application,
        lastOpenedAt: Date.now(),
        source: 'local' as const,
        syncStatus: undefined,
        hasLocalRecord: true,
        hasBackendRecord: false,
      };
      render(
        <WelcomeScreen
          presentation={presentation}
          allowCreateProject={false}
          projects={[recent]}
          tenantApplications={[]}
          onSelectProject={onSelectProject}
        />,
      );

      expect(screen.queryByRole('button', { name: /Authorized Application/ })).toBeNull();
      expect(onSelectProject).not.toHaveBeenCalled();
    },
  );
});
