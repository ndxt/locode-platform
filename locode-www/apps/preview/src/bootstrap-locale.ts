import {
  LocodeCacheWorkspacePersistenceAdapter,
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
  createWorkspacePersistenceService,
  type WorkspacePersistenceAdapter,
} from '../../../packages/editor-ui/src/persistence/workspace-persistence';
import { changeLanguage, DEFAULT_LOCALE, isSupportedLocale } from '@shenbi/i18n';

interface StoredWorkbenchPreferences {
  locale?: string;
}

let latestBootstrap = 0;

export async function bootstrapWorkspaceLocale(
  workspaceId: string,
  adapter: WorkspacePersistenceAdapter = new LocodeCacheWorkspacePersistenceAdapter(),
): Promise<void> {
  const bootstrap = ++latestBootstrap;
  const persistence = createWorkspacePersistenceService(workspaceId, adapter);
  let storedPreferences: StoredWorkbenchPreferences | undefined;
  try {
    storedPreferences = await persistence.getJSON<StoredWorkbenchPreferences>(
      WORKSPACE_PREFERENCES_NAMESPACE,
      WORKSPACE_WORKBENCH_KEY,
    );
  } catch (error) {
    if (bootstrap === latestBootstrap) await changeLanguage(DEFAULT_LOCALE);
    throw error;
  }
  if (bootstrap !== latestBootstrap) return;
  const nextLocale = isSupportedLocale(storedPreferences?.locale)
    ? storedPreferences.locale
    : DEFAULT_LOCALE;
  await changeLanguage(nextLocale);
}
