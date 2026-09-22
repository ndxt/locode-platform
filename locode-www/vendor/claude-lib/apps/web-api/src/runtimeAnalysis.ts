import { randomUUID } from 'node:crypto';
import type { AgentAnalysisScalar, AgentAnalysisView } from '@shenbi/schema';
import type { AuthorizedRuntimeTool } from './runtimeScope.js';
import type { RuntimeSelectionSource } from './runtimeSelections.js';
import { RuntimePolicyError } from './runtimePolicy.js';

const record = (value: unknown): value is Record<string, any> =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const key = (value: unknown): value is string =>
  typeof value === 'string' &&
  /^[A-Za-z][A-Za-z0-9_]{0,63}$/.test(value) &&
  !['constructor', 'prototype'].includes(value);
const scalar = (value: unknown): value is AgentAnalysisScalar =>
  value === null ||
  typeof value === 'boolean' ||
  (typeof value === 'string' && value.length <= 2000) ||
  (typeof value === 'number' && Number.isFinite(value));
const invalid = (message: string): never => {
  throw new RuntimePolicyError(409, message);
};

/** Published column mappings remain discoverable even when the real result has no rows. */
export function describeAnalysisTables(outputSchema: Record<string, any> | undefined) {
  const tables: Array<{
    itemsPath: string[];
    columns: Array<{ field: string; type: string; label: string }>;
  }> = [];
  const root =
    record(outputSchema?.properties?.code) && record(outputSchema?.properties?.data)
      ? outputSchema.properties.data
      : outputSchema;
  const visit = (schema: Record<string, any> | undefined, path: string[]) => {
    if (!record(schema) || path.length > 6 || tables.length >= 4) return;
    if (schema.type === 'array' && record(schema.items?.properties)) {
      const columns = Object.entries(schema.items.properties)
        .filter(
          ([field, definition]) =>
            key(field) &&
            record(definition) &&
            ['string', 'number', 'integer', 'boolean'].includes(definition.type),
        )
        .map(([field, definition]) => ({
          field,
          type: (definition as Record<string, any>).type as string,
          label: String((definition as Record<string, any>).title ?? field).slice(0, 256),
        }));
      if (
        columns.length >= 2 &&
        columns.length <= 12 &&
        columns.filter((c) => ['string', 'number', 'integer'].includes(c.type)).length >= 2 &&
        columns.some((c) => ['number', 'integer'].includes(c.type))
      )
        tables.push({ itemsPath: path, columns });
      return;
    }
    if (record(schema.properties))
      for (const [field, child] of Object.entries(schema.properties))
        if (key(field) && record(child)) visit(child, [...path, field]);
  };
  visit(root, []);
  return tables;
}

export const analysisRequestSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    resultId: {
      type: 'string',
      description: 'Exact selectionResultId from a successful query in THIS turn.',
    },
    itemsPath: {
      type: 'array',
      items: { type: 'string' },
      maxItems: 6,
      description:
        'Path to rows inside the returned result; [] for a result that is already an array. Excludes the result wrapper.',
    },
    kind: { type: 'string', enum: ['table', 'column', 'bar', 'line'] },
    category: { type: 'string', description: 'Declared scalar category/date field in each row.' },
    value: {
      type: 'string',
      description: 'Declared numeric measure field in each row. No calculations or expressions.',
    },
  },
  required: ['resultId', 'itemsPath', 'kind', 'category', 'value'],
};

export const rechartRequestSchema = {
  type: 'object',
  additionalProperties: false,
  properties: {
    analysisId: {
      type: 'string',
      description: 'Exact ID of an authorized analysis snapshot listed in this tool.',
    },
    kind: { type: 'string', enum: ['table', 'column', 'bar', 'line'] },
  },
  required: ['analysisId', 'kind'],
};

/** Query handles and reauthorized private snapshots; neither accepts model-authored data. */
export class RuntimeAnalysisResults {
  private presentations = 0;
  private snapshots = new Map<string, AgentAnalysisView>();

  /** Called only after the source is reauthorized for this session's current identity. */
  remember(view: AgentAnalysisView): void {
    if (view.availability || this.snapshots.size >= 4) return;
    this.snapshots.set(view.id, structuredClone(view));
  }

  availableSnapshots() {
    return [...this.snapshots.values()].map((view) => ({
      analysisId: view.id,
      title: view.source.title,
      query: view.source.query,
      queriedAt: view.source.queriedAt,
      chart: view.chart,
      displayTruncated: view.displayTruncated,
    }));
  }

  snapshotSource(request: unknown): AgentAnalysisView['source'] {
    if (
      !record(request) ||
      Object.keys(request).some((k) => !['analysisId', 'kind'].includes(k)) ||
      typeof request.analysisId !== 'string' ||
      !['table', 'column', 'bar', 'line'].includes(request.kind)
    )
      return invalid(
        'Only an existing analysis ID and chart kind can be changed. Query conditions require a new query.',
      );
    const snapshot = this.snapshots.get(request.analysisId);
    if (!snapshot) return invalid('Analysis snapshot is not available in this conversation.');
    return snapshot.source;
  }

  rechart(request: unknown): AgentAnalysisView {
    this.snapshotSource(request);
    if (this.presentations >= 4)
      return invalid('At most four analysis cards can be shown in one reply.');
    const input = request as { analysisId: string; kind: AgentAnalysisView['chart']['kind'] };
    const view = structuredClone(this.snapshots.get(input.analysisId)!);
    view.id = randomUUID().replaceAll('-', '');
    view.chart.kind = input.kind;
    this.presentations++;
    return view;
  }
  private results = new Map<
    string,
    {
      source: RuntimeSelectionSource;
      contract: AuthorizedRuntimeTool;
      data: unknown;
      queriedAt: string;
    }
  >();

  capture(
    id: string,
    source: RuntimeSelectionSource,
    contract: AuthorizedRuntimeTool,
    data: unknown,
  ): void {
    this.results.set(id, {
      source: structuredClone(source),
      contract,
      data,
      queriedAt: new Date().toISOString(),
    });
  }

  source(request: unknown): RuntimeSelectionSource {
    if (!record(request) || typeof request.resultId !== 'string')
      return invalid('Invalid analysis result reference.');
    const result = this.results.get(request.resultId);
    if (!result) return invalid('Analysis requires a successful authorized query in this turn.');
    return result.source;
  }

  present(request: unknown): AgentAnalysisView {
    if (this.presentations >= 4)
      return invalid('At most four analysis cards can be shown in one reply.');
    this.source(request);
    const input = request as Record<string, any>;
    if (
      Object.keys(input).some(
        (k) => !['resultId', 'itemsPath', 'kind', 'category', 'value'].includes(k),
      ) ||
      !Array.isArray(input.itemsPath) ||
      input.itemsPath.length > 6 ||
      !input.itemsPath.every(key) ||
      !['table', 'column', 'bar', 'line'].includes(input.kind) ||
      !key(input.category) ||
      !key(input.value) ||
      input.category === input.value
    )
      return invalid('Invalid chart mapping; only declared fields and chart kinds are accepted.');
    const captured = this.results.get(input.resultId)!;
    let schema = captured.contract.outputSchema;
    // MCP describes the native HTTP envelope, while the executor returns its data value.
    if (
      record(schema?.properties) &&
      record(schema.properties.code) &&
      record(schema.properties.data)
    )
      schema = schema.properties.data;
    let rows: unknown = captured.data;
    let container: unknown;
    let containerSchema: Record<string, any> | undefined;
    for (const part of input.itemsPath) {
      if (!record(rows) || !Object.hasOwn(rows, part) || !record(schema?.properties?.[part]))
        return invalid(
          'The requested result path is absent from the query or its published output schema.',
        );
      container = rows;
      containerSchema = schema;
      rows = rows[part];
      schema = schema!.properties[part];
    }
    if (!Array.isArray(rows) || schema?.type !== 'array' || !record(schema.items?.properties))
      return invalid(
        'This result has no declared tabular output; use its business page or complete the API output contract.',
      );
    const properties = schema.items.properties;
    if (
      !['string', 'number', 'integer'].includes(properties[input.category]?.type) ||
      !['number', 'integer'].includes(properties[input.value]?.type)
    )
      return invalid(
        'Category and measure must match the published scalar and numeric output fields.',
      );
    const fields = Object.keys(properties).filter(
      (field) =>
        key(field) && ['string', 'number', 'integer', 'boolean'].includes(properties[field]?.type),
    );
    if (fields.length > 12)
      return invalid(
        'This result has too many columns; narrow the query or use its business page.',
      );
    const projected = rows.slice(0, 200).map((row) => {
      if (!record(row)) return invalid('The query did not return object rows.');
      const output: Record<string, AgentAnalysisScalar> = {};
      for (const field of fields) {
        const value = row[field];
        if (value === undefined && !(schema!.items.required ?? []).includes(field)) continue;
        if (!scalar(value)) return invalid('A query value cannot be represented without loss.');
        if (field === input.value && value !== null && typeof value !== 'number')
          return invalid('The measure is not numeric; strings are not silently converted.');
        output[field] = value;
      }
      return output;
    });
    const context =
      record(container) && record(containerSchema?.properties)
        ? Object.entries(containerSchema.properties)
            .filter(([field]) => Object.hasOwn(container, field) && scalar(container[field]))
            .map(([field, definition]) => ({
              field,
              label: typeof definition?.title === 'string' ? definition.title : field,
              value: container[field] as AgentAnalysisScalar,
            }))
        : [];
    if (context.length > 24) return invalid('Result metadata is too large; use its business page.');
    const view: AgentAnalysisView = {
      id: randomUUID().replaceAll('-', ''),
      chart: { kind: input.kind, category: input.category, value: input.value },
      source: {
        optApiId: captured.source.optApiId,
        definitionDigest: captured.source.definitionDigest,
        title: captured.contract.title || captured.source.optApiId,
        description: captured.contract.description || '',
        queriedAt: captured.queriedAt,
        query: structuredClone(captured.source.values),
      },
      columns: fields.map((field) => ({
        field,
        label: typeof properties[field].title === 'string' ? properties[field].title : field,
        description:
          typeof properties[field].description === 'string' ? properties[field].description : '',
      })),
      rows: projected,
      context,
      returnedRows: rows.length,
      displayTruncated: rows.length > projected.length,
    };
    if (JSON.stringify(view).length > 100_000)
      return invalid('Analysis is too large; narrow the query.');
    this.presentations++;
    return view;
  }
}
