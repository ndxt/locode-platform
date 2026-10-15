import { formatUnknown } from './format.js';
import type { FileReadTimelineItem, ToolTimelineItem } from './types.js';
import type { AgentChatTranslator } from './i18n.js';
import {
  formatWorkspacePath,
  formatWorkspacePathText,
  formatWorkspaceToolValue,
} from './workspacePathDisplay.js';

const compactTools = new Set([
  'Read',
  'CreateDirectory',
  'Move',
  'Grep',
  'Glob',
  'LS',
  'List',
  'MCP',
  'mcp',
  'WebFetch',
]);

export function isCompactToolName(toolName: string): boolean {
  return (
    compactTools.has(toolName) ||
    toolName.toLowerCase().includes('grep') ||
    toolName.toLowerCase().includes('glob') ||
    toolName.toLowerCase().includes('read') ||
    toolName.toLowerCase().includes('list') ||
    toolName.toLowerCase().includes('mcp')
  );
}

export function summarizeToolInput(
  item: ToolTimelineItem,
  t?: AgentChatTranslator,
  workspaceRoot?: string,
): string {
  if (item.toolName === 'WebSearch') {
    const input = asRecord(item.input);
    return stringField(input, 'query') ?? t?.('tools.webSearchFallback') ?? 'web search';
  }
  const input = asRecord(formatWorkspaceToolValue(item.input, workspaceRoot));
  if (!input) return compactText(formatUnknown(item.input), 100);
  const sourcePath = stringField(input, 'source_path');
  const destinationPath = stringField(input, 'destination_path');
  const path =
    stringField(input, 'file_path') ?? stringField(input, 'path') ?? stringField(input, 'cwd');
  const pattern =
    stringField(input, 'pattern') ?? stringField(input, 'query') ?? stringField(input, 'glob');
  const url = stringField(input, 'url');
  const command = stringField(input, 'command');
  if (sourcePath && destinationPath) return `${sourcePath} -> ${destinationPath}`;
  if (path && pattern) return `${pattern} in ${path}`;
  if (path) return path;
  if (pattern) return pattern;
  if (url) return url;
  if (command) return command;
  return compactText(formatUnknown(input), 100);
}

export function summarizeToolResult(
  item: ToolTimelineItem,
  t?: AgentChatTranslator,
  workspaceRoot?: string,
): string {
  if (item.toolName === 'WebSearch' && !item.isError && item.status !== 'incomplete') {
    const result = asRecord(item.result);
    const progress = asRecord(item.progress.at(-1));
    const resultCount = numberField(result, 'resultCount') ?? numberField(progress, 'resultCount');
    const query = stringField(result, 'query') ?? stringField(progress, 'query');
    if (resultCount !== undefined && query) {
      return (
        t?.('tools.foundResultsFor', { count: resultCount, query }) ??
        `found ${resultCount} results for "${query}"`
      );
    }
    if (resultCount !== undefined) {
      return t?.('tools.foundResults', { count: resultCount }) ?? `found ${resultCount} results`;
    }
    return t?.('tools.searchingWeb') ?? 'searching the web';
  }
  if (item.result === undefined) {
    if (item.preview !== undefined)
      return compactText(formatUnknown(formatWorkspaceToolValue(item.preview, workspaceRoot)), 120);
    const latestProgress = item.progress.at(-1);
    return latestProgress === undefined
      ? ''
      : compactText(formatUnknown(formatWorkspaceToolValue(latestProgress, workspaceRoot)), 120);
  }
  const result =
    typeof item.result === 'string' &&
    ['Write', 'Edit', 'MultiEdit', 'Move', 'Delete', 'CreateDirectory'].includes(item.toolName)
      ? formatWorkspacePathText(item.result, workspaceRoot)
      : formatUnknown(formatWorkspaceToolValue(item.result, workspaceRoot));
  return compactText(result, 180);
}

export function summarizeFileRead(
  item: FileReadTimelineItem,
  t?: AgentChatTranslator,
  workspaceRoot?: string,
): string {
  const filePath = formatWorkspacePath(item.filePath, workspaceRoot);
  const endLine = item.startLine + Math.max(0, item.numLines - 1);
  const range = item.numLines > 1 ? `${item.startLine}-${endLine}` : `${item.startLine}`;
  const suffix = item.truncated ? (t?.('tools.truncatedSuffix') ?? ' truncated') : '';
  return (
    t?.('tools.fileRange', {
      filePath,
      range,
      totalLines: item.totalLines,
      suffix,
    }) ?? `${filePath}:${range} of ${item.totalLines}${suffix}`
  );
}

export function compactText(text: string, maxLength: number): string {
  const singleLine = text.replace(/\s+/g, ' ').trim();
  if (singleLine.length <= maxLength) return singleLine;
  return `${singleLine.slice(0, Math.max(0, maxLength - 1))}...`;
}

function asRecord(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  return value as Record<string, unknown>;
}

function stringField(record: Record<string, unknown> | undefined, key: string): string | undefined {
  if (!record) return undefined;
  const value = record[key];
  return typeof value === 'string' && value ? value : undefined;
}

function numberField(record: Record<string, unknown> | undefined, key: string): number | undefined {
  const value = record?.[key];
  return typeof value === 'number' && Number.isFinite(value) ? value : undefined;
}
