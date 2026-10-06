import { fireEvent, render, screen } from '@testing-library/react';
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
  it('shows authorized applications without the project action cards or creation wizard', () => {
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
    expect(screen.getAllByText('welcome.selectApplication')).toHaveLength(1);

    fireEvent.click(screen.getByText('Authorized Application'));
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
});
