import type { LocodeApplicationListItem } from '../../locode-shell/src/locode/application';
import type { IdeHistoryOwner } from '@shenbi/editor-core';
import { navigateToProjectConfig } from './hooks/useProjectIdFromUrl';
import { useProjectPicker } from './hooks/useProjectPicker';
import { WelcomeScreen, type WelcomeScreenProps } from './WelcomeScreen';

type ApplicationPickerPageProps = Pick<
  WelcomeScreenProps,
  'tenantOptions' | 'selectedTopUnit' | 'tenantApplicationsLoading' | 'onSelectTenant'
> & {
  backendApplications: LocodeApplicationListItem[];
  ideHistoryOwner?: IdeHistoryOwner | undefined;
};

export function ApplicationPickerPage({
  backendApplications,
  ideHistoryOwner,
  tenantOptions,
  selectedTopUnit,
  onSelectTenant,
  tenantApplicationsLoading,
}: ApplicationPickerPageProps) {
  const { recentProjects, tenantApplications, openProject } = useProjectPicker({
    ideHistoryOwner,
    backendApplications,
    selectedTopUnit,
    onSelectTenant,
    onSelectProject: navigateToProjectConfig,
  });
  return (
    <div className="theme-light">
      <WelcomeScreen
        presentation="page"
        allowCreateProject={false}
        projects={recentProjects}
        tenantApplications={tenantApplications}
        onSelectProject={openProject}
        tenantOptions={tenantOptions}
        selectedTopUnit={selectedTopUnit}
        onSelectTenant={onSelectTenant}
        tenantApplicationsLoading={tenantApplicationsLoading}
      />
    </div>
  );
}
