import { validatePage } from './page';
import { validateGateway } from './gateway';
import { validateWorkflow } from './workflow';
import type { DocumentValidationInput, ValidationIssue } from './types';

export * from './types';
export * from './shared';
export { validatePage, validateGateway, validateWorkflow };
export { getWorkflowConnectionViolation } from './workflow';
export {
  getGatewayPorts,
  validateGatewayConnection,
  areGatewayPortTypesCompatible,
} from './gateway';

export function validateDocument(input: DocumentValidationInput): ValidationIssue[] {
  switch (input.kind) {
    case 'page':
    case 'mobile':
      return validatePage(input.content, input.surface ?? input.kind);
    case 'api':
      return validateGateway(input.content);
    case 'flow':
      return validateWorkflow(input.content);
  }
}
