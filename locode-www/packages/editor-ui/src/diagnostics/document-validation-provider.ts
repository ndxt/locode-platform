import { validateDocument } from '@shenbi/schema';
import type { DiagnosticProviderContribution } from '@shenbi/editor-plugin-api';

export const documentValidationProvider: DiagnosticProviderContribution = {
  id: 'document.validation',
  fileTypes: ['page', 'mobile', 'api', 'flow'],
  provide: ({ file, content }) =>
    validateDocument({
      kind: file.type as 'page' | 'mobile' | 'api' | 'flow',
      content,
    }),
};
