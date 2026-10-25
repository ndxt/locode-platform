import type { RuntimeTool } from '@local/claude-code-agent-runtime/browser';
import type { FileProblemsPage, ReadFileProblemsRequest } from '@shenbi/editor-plugin-api';

export const LOCODE_FILE_PROBLEMS_TOOL_NAME = 'mcp__locode_file__problems';

export type LocodeFileProblemsReader = (
  request: ReadFileProblemsRequest,
) => Promise<FileProblemsPage>;

interface ProblemsInput {
  path: string;
  offset?: number;
  limit?: number;
  reportVersion?: string;
}

export function createLocodeFileProblemsTools(options: {
  readFileProblems?: LocodeFileProblemsReader | undefined;
}): RuntimeTool[] {
  return [
    {
      name: LOCODE_FILE_PROBLEMS_TOOL_NAME,
      description:
        'Read the editor problem report for an exact workspace file path: page, mobile ' +
        'page, API, workflow, database or ontology. Page/mobile/API/workflow/database read the ' +
        'Console report; ontology reads its native Validation and Publication report. ' +
        'Uses the current editor working copy when ' +
        'available and preserves host status, messages and issue targets. source=saved means a clean ' +
        'editor document, not confirmed native persistence or independent readback. Read every hasMore page ' +
        'using nextOffset and the original reportVersion: offset > 0 requires reportVersion. ' +
        'Restart from offset 0 if the report changes. ' +
        'Only ready, complete reports establish the full problem list. This read does not save, ' +
        'repair or publish files.',
      searchTerms: [
        'problems',
        'diagnostics',
        'validation',
        '问题',
        '全部问题',
        '校验',
        '报错',
        '页面',
        '接口',
        '流程',
        '表结构',
        '本体',
      ],
      inputSchema: {
        type: 'object',
        properties: {
          path: { type: 'string', minLength: 1, description: 'Exact workspace file path.' },
          offset: {
            type: 'integer',
            minimum: 0,
            description: 'Zero-based issue offset. When greater than 0, include reportVersion.',
          },
          limit: { type: 'integer', minimum: 1 },
          reportVersion: {
            type: 'string',
            minLength: 1,
            description: 'Original reportVersion from the first page; required when offset > 0.',
          },
        },
        required: ['path'],
        allOf: [
          {
            if: { properties: { offset: { minimum: 1 } }, required: ['offset'] },
            then: { required: ['reportVersion'] },
          },
        ],
        additionalProperties: false,
      },
      effects: { workspace: 'read', external: 'read' },
      async *execute(input, context) {
        yield* [];
        let value: ProblemsInput;
        try {
          value = parseInput(input);
        } catch (error) {
          return failure(error, 'FILE_PROBLEMS_INPUT_INVALID');
        }
        const workspace = context.services.workspace;
        if (!options.readFileProblems || !workspace.resolveFileIdentity)
          return failure(
            'The editor file problems capability is unavailable in this host.',
            'FILE_PROBLEMS_UNAVAILABLE',
          );
        try {
          const signal = context.services.abortSignal;
          signal.throwIfAborted();
          const identity = await workspace.resolveFileIdentity(value.path);
          if (!identity)
            return failure(
              `No workspace file exists at ${value.path}; directories are not supported.`,
              'FILE_PROBLEMS_NOT_FOUND',
            );
          signal.throwIfAborted();
          const page = await options.readFileProblems({
            fileId: identity.id,
            offset: value.offset,
            limit: value.limit,
            reportVersion: value.reportVersion,
            signal,
          });
          return { content: JSON.stringify(page), data: page };
        } catch (error) {
          return failure(error, 'FILE_PROBLEMS_READ_FAILED');
        }
      },
    },
  ];
}

function parseInput(input: unknown): ProblemsInput {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error('An exact workspace file path is required.');
  const value = input as Record<string, unknown>;
  if (Object.keys(value).some((key) => !['path', 'offset', 'limit', 'reportVersion'].includes(key)))
    throw new Error('Only path, offset, limit and reportVersion are accepted.');
  if (
    typeof value.path !== 'string' ||
    !value.path.trim() ||
    value.path !== value.path.trim() ||
    /[\\:]/.test(value.path) ||
    [...value.path].some((character) => character.charCodeAt(0) < 32) ||
    value.path.split('/').some((segment) => segment === '.' || segment === '..')
  )
    throw new Error('Use an exact workspace file path without traversal.');
  const result: ProblemsInput = { path: value.path };
  for (const key of ['offset', 'limit'] as const) {
    const number = value[key];
    if (number === undefined) continue;
    if (
      typeof number !== 'number' ||
      !Number.isSafeInteger(number) ||
      number < (key === 'offset' ? 0 : 1)
    )
      throw new Error(
        `${key} must be a ${key === 'offset' ? 'non-negative' : 'positive'} safe integer.`,
      );
    result[key] = number;
  }
  if (value.reportVersion !== undefined) {
    if (typeof value.reportVersion !== 'string' || !value.reportVersion.trim())
      throw new Error('reportVersion must be a non-empty string.');
    result.reportVersion = value.reportVersion;
  }
  if ((result.offset ?? 0) > 0 && !result.reportVersion)
    throw new Error('Continuation pages require the original reportVersion from the first page.');
  return result;
}

function failure(error: unknown, errorCode: string) {
  return {
    isError: true,
    errorCode,
    content: error instanceof Error ? error.message : String(error),
  };
}
