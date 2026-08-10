interface LocodeExternalWorkspaceChangeBase {
  applicationId: string;
  statusScope: string;
  source: 'locode-mcp-realtime';
  changeId: string;
  detectedAt: number;
}

export type LocodeExternalWorkspaceChange =
  | (LocodeExternalWorkspaceChangeBase & {
      reason: 'file-tree-manifest-updated';
      fileTreeUpdatedAt: string;
      fileTreeRevision: string;
    })
  | (LocodeExternalWorkspaceChangeBase & {
      reason: 'application-map-updated';
      applicationMapRevision: number;
    });
