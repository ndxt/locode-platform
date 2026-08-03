export interface LocodeExternalWorkspaceChange {
  applicationId: string;
  statusScope: string;
  source: 'locode-mcp-realtime';
  fileTreeUpdatedAt: string;
  fileTreeRevision: string;
  changeId: string;
  reason: 'file-tree-manifest-updated';
  detectedAt: number;
}
