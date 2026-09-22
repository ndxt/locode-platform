/** Display-only mappings. Data and provenance are supplied by the authorized query executor. */
export interface AgentChartSpec {
  kind: 'table' | 'column' | 'bar' | 'line';
  category: string;
  value: string;
}

export type AgentAnalysisScalar = string | number | boolean | null;

export interface AgentAnalysisView {
  id: string;
  chart: AgentChartSpec;
  source: {
    optApiId: string;
    definitionDigest: string;
    title: string;
    description: string;
    queriedAt: string;
    query: Record<string, unknown>;
  };
  columns: Array<{ field: string; label: string; description: string }>;
  rows: Array<Record<string, AgentAnalysisScalar>>;
  context: Array<{ field: string; label: string; value: AgentAnalysisScalar }>;
  returnedRows: number;
  displayTruncated: boolean;
  /** Historical snapshots must be reauthorized before they are returned to a browser. */
  availability?: 'denied' | 'changed' | 'unavailable';
}
