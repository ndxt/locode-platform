import { collectTableDesignStructureIssues } from '@shenbi/schema';
import { ErDisplayError, erMessage } from './i18n';

/** The schema owns structure; this wrapper only uses the existing localized UI message. */
export function assertLiveTableDesignStructure(value: unknown): void {
  if (collectTableDesignStructureIssues(value).length)
    throw new ErDisplayError(erMessage('ui.invalidDatabaseDesignContentFormat'));
}
