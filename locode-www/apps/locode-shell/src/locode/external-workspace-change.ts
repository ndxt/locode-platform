export interface LocodeExternalWorkspaceChange {
  applicationId: string;
  source: 'locode-mcp-realtime';
  fileTreeUpdatedAt: string;
  reason: 'file-tree-manifest-updated';
  detectedAt: number;
}
