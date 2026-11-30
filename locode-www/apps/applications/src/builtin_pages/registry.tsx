import { LoginPage } from './login/default';
import { DefaultFramework } from './framework/default';
import { AssistantFramework } from './framework/assistant';
import { ASSISTANT_FRAMEWORK_ID } from '@shenbi/schema';

/** Stable IDs are independent of filenames and application resource IDs. */
export const builtinLoginPages = { 'login-default': LoginPage };
export const builtinFrameworkPages = {
  'framework-default': DefaultFramework,
  [ASSISTANT_FRAMEWORK_ID]: AssistantFramework,
};
