export interface ValidationIssue {
  code: string;
  level: 'error' | 'warning' | 'info';
  messageKey: string;
  params?: Record<string, string | number>;
  target: {
    path: string;
    nodeId?: string;
    edgeId?: string;
    groupId?: string;
    fieldKey?: string;
  };
}

export interface DocumentValidationInput {
  kind: 'page' | 'mobile' | 'api' | 'flow';
  surface?: 'page' | 'mobile';
  content: unknown;
}
