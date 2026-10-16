import { apiTestCaseDefinitions, apiTestCasesSchema } from './apiTestCaseSchema.js';
import { acceptancePlanInputSchema } from './acceptancePlan.js';
import { approvalReadbackInputSchema } from './approvalReadbackSchema.js';
import { LOCODE_API_WRITER_WORK_ORDER_SCHEMA } from './apiWriterWorkOrder.js';
import { DATABASE_DRAFT_INDEXES_SCHEMA, DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { planReadSchema, planStageSchema } from './planSchema.js';
import {
  researchExtractSchema,
  researchFetchSchema,
  researchSearchSchema,
  researchReadSchema,
} from './researchSourceSchema.js';

export const LOCODE_CONTEXT_GET_TOOL_NAME = 'mcp__locode_context__get';
export const LOCODE_MODULE_CREATE_TOOL_NAME = 'mcp__locode_module__create';
export const LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME = 'mcp__locode_permission__read_context';
export const LOCODE_PERMISSION_STAGE_TOOL_NAME = 'mcp__locode_permission__stage';
export const LOCODE_PERMISSION_COMMIT_TOOL_NAME = 'mcp__locode_permission__commit';
export const LOCODE_PLAN_READ_TOOL_NAME = 'mcp__locode_plan__read';
export const LOCODE_PLAN_STAGE_TOOL_NAME = 'mcp__locode_plan__stage';
export const LOCODE_RESEARCH_EXTRACT_TOOL_NAME = 'mcp__locode_research__extract';
export const LOCODE_RESEARCH_FETCH_TOOL_NAME = 'mcp__locode_research__fetch';
export const LOCODE_RESEARCH_SEARCH_TOOL_NAME = 'mcp__locode_research__search';
export const LOCODE_RESEARCH_READ_TOOL_NAME = 'mcp__locode_research__read';
export const LOCODE_ARTIFACT_PUBLISH_TOOL_NAME = 'mcp__locode_artifact__publish';
export const LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME = 'mcp__locode_ontology__schema';
export const LOCODE_ONTOLOGY_SCOPE_TOOL_NAME = 'mcp__locode_ontology__scope';
export const LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME = 'mcp__locode_ontology__candidates';
export const LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME = 'mcp__locode_ontology__transition_draft';
export const LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME = 'mcp__locode_ontology__approval_draft';
export const LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME = 'mcp__locode_ontology__query_draft';
export const LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME = 'mcp__locode_ontology__summary';
export const LOCODE_ONTOLOGY_FULL_TOOL_NAME = 'mcp__locode_ontology__full';
export const LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME = 'mcp__locode_ontology__neighborhood';
export const LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME = 'mcp__locode_ontology__validate';
export const LOCODE_ONTOLOGY_DRIFT_TOOL_NAME = 'mcp__locode_ontology__drift';
export const LOCODE_APPLICATION_LIST_TOOL_NAME = 'mcp__locode_application__list';
export const LOCODE_SKILL_LIST_TOOL_NAME = 'mcp__locode_skill__list';
export const LOCODE_SKILL_READ_TOOL_NAME = 'mcp__locode_skill__read';
export const LOCODE_ID_GENERATE_TOOL_NAME = 'mcp__locode_id__generate';
export const LOCODE_DB_LIST_RESOURCES_TOOL_NAME = 'mcp__locode_db__list_resources';
export const LOCODE_DB_READ_CONTEXT_TOOL_NAME = 'mcp__locode_db__read_context';
export const LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME = 'mcp__locode_db__stage_design_document';
export const LOCODE_DB_READ_TABLE_DATA_TOOL_NAME = 'mcp__locode_db__read_table_data';
export const LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME = 'mcp__locode_db__insert_table_rows';
export const LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME = 'mcp__locode_db__update_table_rows';
export const LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME = 'mcp__locode_db__delete_table_rows';
export const LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME = 'mcp__locode_db__seed_mock_data';
export const LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME = 'mcp__locode_db__create_draft_table';
export const LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME =
  'mcp__locode_db__save_draft_table_columns';
export const LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME =
  'mcp__locode_db__preview_publish_table_sql';
export const LOCODE_DB_REVERT_TABLE_TOOL_NAME = 'mcp__locode_db__revert_table';
export const LOCODE_DB_PUBLISH_TABLE_TOOL_NAME = 'mcp__locode_db__publish_table';
export const LOCODE_DB_SYNC_METADATA_TOOL_NAME = 'mcp__locode_db__sync_metadata';
export const LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME = 'mcp__locode_db__save_metadata_relation';
export const LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME =
  'mcp__locode_db__update_metadata_columns';
export const LOCODE_DICTIONARY_LIST_TOOL_NAME = 'mcp__locode_dictionary__list';
export const LOCODE_DICTIONARY_READ_TOOL_NAME = 'mcp__locode_dictionary__read';
export const LOCODE_DICTIONARY_CREATE_TOOL_NAME = 'mcp__locode_dictionary__create';
export const LOCODE_DICTIONARY_UPDATE_TOOL_NAME = 'mcp__locode_dictionary__update';
export const LOCODE_FILE_READ_TOOL_NAME = 'mcp__locode_file__read';
export const LOCODE_FILE_SEARCH_TOOL_NAME = 'mcp__locode_file__search';
export const LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME =
  'mcp__locode_test__read_api_test_context';
export const LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME = 'mcp__locode_test__validate_api_static';
export const LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME = 'mcp__locode_test__save_api_test_cases';
export const LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME = 'mcp__locode_api__read_contract_context';
export const LOCODE_API_SKELETON_TOOL_NAME = 'mcp__locode_api__skeleton';
export const LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME =
  'mcp__locode_api__save_contract_metadata';
export const LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME =
  'mcp__locode_test__read_page_test_context';
export const LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME = 'mcp__locode_test__validate_page_static';
export const LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME = 'mcp__locode_test__save_page_test_cases';
export const LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME = 'mcp__locode_test__run_saved_test_cases';
export const LOCODE_ARTIFACT_DIFF_TOOL_NAME = 'mcp__locode_artifact__diff';
export const LOCODE_ARTIFACT_VALIDATE_TOOL_NAME = 'mcp__locode_artifact__validate';
export const LOCODE_ARTIFACT_STAGE_TOOL_NAME = 'mcp__locode_artifact__stage';
export const LOCODE_ARTIFACT_COMMIT_TOOL_NAME = 'mcp__locode_artifact__commit';
export const LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME =
  'mcp__locode_artifact__resolve_uncertain';
export const LOCODE_GATEWAY_RUN_TOOL_NAME = 'mcp__locode_gateway__run';
export const LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME = 'mcp__locode_flow__list_instances';
export const LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME = 'mcp__locode_flow__get_instance_graph';
export const LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME = 'mcp__locode_flow__verify_approval';
export const LOCODE_FLOW_LIST_LOGS_TOOL_NAME = 'mcp__locode_flow__list_logs';
export const LOCODE_FLOW_LAYOUT_TOOL_NAME = 'mcp__locode_flow__layout';
export const LOCODE_MENU_LIST_TOOL_NAME = 'mcp__locode_menu__list';
export const LOCODE_MENU_VALIDATE_TOOL_NAME = 'mcp__locode_menu__validate';
export const LOCODE_MENU_STAGE_TOOL_NAME = 'mcp__locode_menu__stage';
export const LOCODE_MENU_COMMIT_TOOL_NAME = 'mcp__locode_menu__commit';
export const LOCODE_FILE_TREE_LIST_TOOL_NAME = 'mcp__locode_file_tree__list';
export const LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME = 'mcp__locode_file_operation__validate';
export const LOCODE_FILE_OPERATION_STAGE_TOOL_NAME = 'mcp__locode_file_operation__stage';
export const LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME = 'mcp__locode_file_operation__commit';

type ToolInputSchema = {
  type: 'object';
  properties?: Record<string, unknown>;
  required?: string[];
  additionalProperties?: boolean;
  [key: string]: unknown;
};

const workflowElementLayoutInputSchema = {
  type: 'object',
  properties: {
    version: { const: 1 },
    mode: { type: 'string', enum: ['auto', 'manual'] },
    fixed: { type: 'boolean' },
  },
  required: ['version', 'mode'],
  additionalProperties: false,
};

const LOCODE_BASE_TOOLS: Array<{
  name: string;
  description: string;
  inputSchema: ToolInputSchema;
}> = [
  {
    name: LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
    description:
      'Import selected requirements material using the configured host extractor. Use short text, an authorized platform fileId, or a path relative to the independently configured research root. Word/PDF/text are parsed by the host; empty or unsupported extraction fails explicitly. Returns an opaque scoped sourceId, content hash and citation metadata; read long content in bounded pages. No client-supplied tenant or session scope.',
    inputSchema: researchExtractSchema,
  },
  {
    name: LOCODE_RESEARCH_FETCH_TOOL_NAME,
    description:
      'Fetch a selected research URL using the configured host service. Returns citation metadata and a content-bound sourceId, or an explicit redirect that requires selecting the new URL. Credentials and private-address preflight targets are rejected. Search snippets do not prove a normative claim; fetch/read the actual source and preserve its version and applicable region.',
    inputSchema: researchFetchSchema,
  },
  {
    name: LOCODE_RESEARCH_SEARCH_TOOL_NAME,
    description:
      'Search domain standards or competitor evidence using the host configured search provider. Reports not_configured, unsupported, empty or failed distinctly; never invents results or rebuilds model configuration. Returned snippets are discovery evidence; use fetch/read for a citable source.',
    inputSchema: researchSearchSchema,
  },
  {
    name: LOCODE_RESEARCH_READ_TOOL_NAME,
    description:
      'Read a bounded page from a frozen material or web source in the current authenticated application/tenant/session scope. Preserve sourceId/hash/cursor; a cursor cannot switch source or content. Continue while hasMore. Sources are currently session-memory snapshots; after process restart re-import the original citation and compare its hash.',
    inputSchema: researchReadSchema,
  },
  {
    name: LOCODE_PLAN_READ_TOOL_NAME,
    description:
      'List ordinary Markdown plan candidates or read the explicitly selected planDocId in full. Returns native identity, generation/node/content revisions, source digest and readable task intent with diagnostics. Multiple plans are never chosen automatically. Markdown status is not machine proof, and reading a plan does not establish current acceptance or restore a runtime ledger.',
    inputSchema: planReadSchema,
  },
  {
    name: LOCODE_PLAN_STAGE_TOOL_NAME,
    description:
      'Stage a complete ordinary Markdown source merged against the exact plan_read identity, generation/node/content revisions and digest. Preserve human-authored content and selected task identities when updating progress. Review and save with the existing artifact_commit stageId and independently read back. Staging never saves, executes business work or creates acceptance evidence; the local execution ledger remains separate.',
    inputSchema: planStageSchema,
  },
  {
    name: LOCODE_FLOW_LAYOUT_TOOL_NAME,
    description:
      'Preview a standalone workflow layout using the same engine as the editor. Defaults to optimize/all/preserve: protects fixed/manual elements and legacy positions. Use rearrange with scope all for a new graph, route to change paths without moving nodes, or selection for a bounded edit. Returns the complete candidate document, status, changed IDs, protection reasons and before/after quality metrics; never saves or publishes. Resetting manual routes requires manualRoutes: reset and never unlocks fixed elements. Business IDs, order and conditions are preserved.',
    inputSchema: {
      type: 'object',
      properties: {
        document: {
          type: 'object',
          properties: {
            type: { const: 'workflow-flow' },
            nodes: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', minLength: 1 },
                  type: { type: 'string', minLength: 1 },
                  x: { type: 'number' },
                  y: { type: 'number' },
                  layout: workflowElementLayoutInputSchema,
                },
                required: ['id', 'type', 'x', 'y'],
                additionalProperties: true,
              },
            },
            edges: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', minLength: 1 },
                  startNodeId: { type: 'string', minLength: 1 },
                  endNodeId: { type: 'string', minLength: 1 },
                },
                required: ['id', 'startNodeId', 'endNodeId'],
                additionalProperties: true,
              },
            },
            groups: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', minLength: 1 },
                  layout: workflowElementLayoutInputSchema,
                },
                required: ['id'],
                additionalProperties: true,
              },
            },
            stages: {
              type: 'array',
              items: {
                type: 'object',
                properties: {
                  stageCode: { type: 'string', minLength: 1 },
                  layout: workflowElementLayoutInputSchema,
                },
                required: ['stageCode'],
                additionalProperties: true,
              },
            },
          },
          required: ['type', 'nodes', 'edges'],
          additionalProperties: true,
        },
        direction: { type: 'string', enum: ['vertical', 'horizontal'] },
        mainPathEdgeIds: { type: 'array', items: { type: 'string' }, uniqueItems: true },
        operation: { type: 'string', enum: ['optimize', 'rearrange', 'route'] },
        scope: {
          oneOf: [
            {
              type: 'object',
              properties: { type: { const: 'all' } },
              required: ['type'],
              additionalProperties: false,
            },
            {
              type: 'object',
              properties: {
                type: { const: 'selection' },
                nodeIds: {
                  type: 'array',
                  items: { type: 'string', minLength: 1 },
                  uniqueItems: true,
                },
                groupIds: {
                  type: 'array',
                  items: { type: 'string', minLength: 1 },
                  uniqueItems: true,
                },
                stageIds: {
                  type: 'array',
                  items: { type: 'string', minLength: 1 },
                  uniqueItems: true,
                  description: 'Stage identifiers are stageCode values.',
                },
              },
              required: ['type'],
              additionalProperties: false,
            },
          ],
        },
        manualRoutes: { type: 'string', enum: ['preserve', 'reset'] },
      },
      required: ['document'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_SKILL_LIST_TOOL_NAME,
    description:
      'List bundled Locode skills. Prefer a client-native installed skill when available; use skill_read as the portable fallback.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_SKILL_READ_TOOL_NAME,
    description:
      'Read a bundled Locode skill file by skill name and relative path. Paths are confined to that skill directory.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        path: { type: 'string', default: 'SKILL.md' },
      },
      required: ['name'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ID_GENERATE_TOOL_NAME,
    description: 'Generate a stable Locode identifier from a string value using SHA-256.',
    inputSchema: {
      type: 'object',
      properties: {
        value: { type: 'string' },
        length: { type: 'number', minimum: 1, maximum: 64, default: 22 },
        count: { type: 'number', minimum: 1, maximum: 100, default: 1 },
      },
      required: ['value'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_APPLICATION_LIST_TOOL_NAME,
    description:
      'List all Locode applications the authenticated user participates in across their tenants. Use refresh:true to bypass the five-minute cache.',
    inputSchema: {
      type: 'object',
      properties: { refresh: { type: 'boolean' } },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ARTIFACT_PUBLISH_TOOL_NAME,
    description:
      'Preview or publish one saved API/PageSchema/mobile/workflow draft using its native resource ID. This tool does not publish ontology: never pass an ontology document ID as api, flow or another supported type. Ontology publication currently uses the IDE Model Review panel after current design approval; if unavailable, retain its publication task as awaiting developer publication/blocked. Reviewed-draft generation does not complete a required publication task. Default is read-only: validate saved content and return its exact native draftDigest and contentRevision. Flow status also returns the native published flowVersion as a positive integer, or null when unpublished; use that observed version for reviewed approval acceptance rather than guessing from the draft. A valid unpublished/modified preview returns nextAction.kind=confirm_publish and its exact input. Within an authorized release scope, use that input; do not repeat the preview or resave the draft. nextAction.kind=none means the validated version is already published. Errors never suggest a confirmation replay. The backend atomically checks the digest and independently rereads publication status; never retries uncertain writes. Saves/stage commits do not publish. Workflow status requires a runnable published definition and preserves semantics across generated runtime IDs. Publication does not prove business runtime acceptance. React-source publication is not implied. Optional acceptancePlan binds the exact plan_read native plan versions/digest; genuine host proof returns a reviewable progressStage without committing it. Stale binding or missing proof preserves the native result and never retries the operation.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string', minLength: 1 },
        fileType: { type: 'string', enum: ['api', 'page', 'mobile', 'flow'] },
        confirmPublish: { type: 'boolean', default: false },
        expectedDraftDigest: { type: 'string', minLength: 1 },
        acceptancePlan: acceptancePlanInputSchema,
      },
      required: ['fileId', 'fileType'],
      additionalProperties: false,
      allOf: [
        {
          if: { properties: { confirmPublish: { const: true } }, required: ['confirmPublish'] },
          then: { required: ['expectedDraftDigest'] },
        },
      ],
    },
  },
  {
    name: LOCODE_CONTEXT_GET_TOOL_NAME,
    description:
      'Read a compact application/module index, full artifact counts, default module IDs and available skills. No draft bodies. Follow modulePage.nextOffset; use file_search then file_read for artifacts. Request includeDescriptions:true only for requirements, optionally one moduleId. Context discovery does not prove runtime permissions or publication.',
    inputSchema: {
      type: 'object',
      properties: {
        offset: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        moduleId: { type: 'string', minLength: 1 },
        includeDescriptions: { type: 'boolean' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_MODULE_CREATE_TOOL_NAME,
    description:
      'Preview or create one ordinary business module in the current application. Allocate a stable 22-character moduleId first; default is read-only preview, confirmWrite:true creates and independently reads back. Retries reuse the same ID and never overwrite an existing different module. A workspace directory is not a module. Does not create menus, users or permission grants. Use the returned moduleId for ontology/API/flow ownership.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', pattern: '^[A-Za-z0-9_-]{22}$' },
        moduleName: { type: 'string', minLength: 1 },
        moduleDesc: { type: 'string' },
        preModuleId: { type: 'string', minLength: 1 },
        confirmWrite: { type: 'boolean', default: false },
      },
      required: ['moduleId', 'moduleName'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME,
    description:
      'Read the canonical Locode business ontology JSON Schema used by server-side validation. Use this for generators and local validation instead of maintaining a copied schema.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_ONTOLOGY_SCOPE_TOOL_NAME,
    description:
      'Discover the latest published ontologies in one application module. Follow nextOffset while hasMore; stable storage-ID order, default 50 per page. Restart discovery when publications or permissions change; pages are not a snapshot. Use before summary when storage ontologyId is unknown. Embedded Preview defaults moduleId from the current route.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: {
          type: 'string',
          description:
            'Business module ID. Optional only when the host provides the current module.',
        },
        offset: { type: 'integer', minimum: 0, maximum: 2147483647 },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME,
    description:
      'List independent design candidates in one module. Requires developer access. Returns IDs, review status, revision and content hash only; no candidate is automatically accepted or selected for generation. Follow nextOffset; pages are not a snapshot.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', minLength: 1 },
        offset: { type: 'integer', minimum: 0, maximum: 2147483647 },
        limit: { type: 'integer', minimum: 1, maximum: 200 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME,
    description:
      'Generate a conditional DDE state-write fragment from the current approved design and explicitly selected accepted candidates. Developer access required. Binding must come from verified table metadata; storedKeyExpression must reference a previously loaded record. Returns review evidence and blockers. Does not save, publish, execute, approve, authorize an actor, or bind a workflow task; runnable is always false.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', minLength: 1 },
        lifecycleId: { type: 'string', minLength: 1 },
        transitionId: { type: 'string', minLength: 1 },
        binding: {
          type: 'object',
          properties: {
            serviceId: { type: 'string', minLength: 1 },
            tableId: { type: 'string', minLength: 1 },
            tableName: { type: 'string', pattern: '^[a-zA-Z_][a-zA-Z0-9_]*$' },
          },
          required: ['serviceId', 'tableId', 'tableName'],
          additionalProperties: false,
        },
        storedKeyExpression: { type: 'string', minLength: 1, maxLength: 1024 },
        candidateIds: {
          type: 'array',
          maxItems: 20,
          uniqueItems: true,
          items: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$' },
        },
      },
      required: ['moduleId', 'lifecycleId', 'transitionId', 'binding', 'storedKeyExpression'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME,
    description:
      'Generate a bounded owner-only SQL query fragment from the approved object model. Action and lifecycle candidates do not affect queries; omit candidateIds. Requires explicit output fields, owner/time properties and storage binding. Uses session identity and validatedQuery time bounds, never request parameter passthrough. First page only. Does not read business data, save, publish or execute. Enclosing API still needs field permissions, session/time validation and database verification.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', minLength: 1 },
        options: {
          type: 'object',
          properties: {
            objectId: { type: 'string', minLength: 1 },
            ownerProperty: { type: 'string', minLength: 1 },
            timeProperty: { type: 'string', minLength: 1 },
            pageSize: { type: 'integer', minimum: 1, maximum: 200 },
            api: {
              type: 'object',
              description:
                'Optional complete GET draft with session and strict calendar-date guards. fromDate/toDate use backend timezone, inclusive/exclusive.',
              properties: {
                apiId: { type: 'string', pattern: '^[A-Za-z0-9_-]+$' },
                routeUrl: { type: 'string', pattern: '^/' },
                timeContract: { const: 'server-local-calendar-date' },
              },
              required: ['apiId', 'routeUrl', 'timeContract'],
              additionalProperties: false,
            },
            properties: {
              type: 'array',
              minItems: 1,
              maxItems: 100,
              uniqueItems: true,
              items: { type: 'string', minLength: 1 },
            },
            binding: {
              type: 'object',
              properties: {
                serviceId: { type: 'string', minLength: 1 },
                tableId: { type: 'string', minLength: 1 },
                tableName: { type: 'string', pattern: '^[A-Za-z_][A-Za-z0-9_]*$' },
              },
              required: ['serviceId', 'tableId', 'tableName'],
              additionalProperties: false,
            },
          },
          required: [
            'objectId',
            'ownerProperty',
            'timeProperty',
            'pageSize',
            'properties',
            'binding',
          ],
          additionalProperties: false,
        },
      },
      required: ['moduleId', 'options'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME,
    description:
      'Generate a complete approval/writeback DDE draft for a reviewed single-reviewer terminal workflow. Loads approved design and explicit accepted candidates, checks revisions again, binds persisted record to workflow, uses session identity, rejects self-review and reconciles completed decisions on retry. Only supports state effects. Workflow binding and reviewer must be explicitly reviewed. Does not save, publish or execute; runtime permissions and cross-resource recovery require real acceptance.',
    inputSchema: {
      type: 'object',
      properties: {
        moduleId: { type: 'string', minLength: 1 },
        candidateIds: {
          type: 'array',
          maxItems: 20,
          uniqueItems: true,
          items: { type: 'string', pattern: '^[A-Za-z0-9][A-Za-z0-9_.-]{0,99}$' },
        },
        options: {
          type: 'object',
          properties: {
            apiId: { type: 'string', minLength: 1 },
            routeUrl: { type: 'string', pattern: '^/' },
            lifecycleId: { type: 'string', minLength: 1 },
            transitionId: { type: 'string', minLength: 1 },
            applicantProperty: { type: 'string', minLength: 1 },
            reviewerUserCode: { type: 'string', minLength: 1 },
            flowCode: { type: 'string', minLength: 1 },
            nodeCode: { type: 'string', minLength: 1 },
            approvalResult: { type: 'string', enum: ['agree', 'reject'] },
            binding: {
              type: 'object',
              properties: {
                serviceId: { type: 'string', minLength: 1 },
                tableId: { type: 'string', minLength: 1 },
                tableName: { type: 'string', pattern: '^[a-zA-Z_][a-zA-Z0-9_]*$' },
              },
              required: ['serviceId', 'tableId', 'tableName'],
              additionalProperties: false,
            },
          },
          required: [
            'apiId',
            'routeUrl',
            'lifecycleId',
            'transitionId',
            'applicantProperty',
            'reviewerUserCode',
            'flowCode',
            'nodeCode',
            'approvalResult',
            'binding',
          ],
          additionalProperties: false,
        },
      },
      required: ['moduleId', 'options'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME,
    description:
      'Read the compact summary of a published business ontology (objects with ids/labels/aliases/keys/groups and actions with kind/risk/target). Inferred elements and hide-sensitive properties are excluded. Follow nextOffset while hasMore; keep the same keyword and restart if version or caller permissions change. detailsOmitted entries can be explored with full. Use this first before full/neighborhood.',
    inputSchema: {
      type: 'object',
      properties: {
        ontologyId: {
          type: 'string',
          description:
            'Published storage ID returned by /app/ontology/published/{applicationId}/{moduleId}/{slug}; not the semantic slug. Results are caller-filtered and may be truncated at 32 KiB.',
        },
        keyword: {
          type: 'string',
          description:
            'Search visible object names, aliases and business descriptions, including related discoverable actions.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Combined object/action limit; defaults to 50.',
        },
        offset: {
          type: 'integer',
          minimum: 0,
          maximum: 2147483647,
          description: 'Offset in caller-filtered results (objects then actions); defaults to 0.',
        },
      },
      required: ['ontologyId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_FULL_TOOL_NAME,
    description:
      'Read one ontology object in full: properties (hide-sensitive excluded), links, related actions and lifecycle from the published ontology version.',
    inputSchema: {
      type: 'object',
      properties: {
        ontologyId: {
          type: 'string',
          description:
            'Published storage ID returned by /app/ontology/published/{applicationId}/{moduleId}/{slug}; not the semantic slug. Results are caller-filtered and may be truncated at 32 KiB.',
        },
        objectId: { type: 'string' },
      },
      required: ['ontologyId', 'objectId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME,
    description:
      'Read the one- or two-hop neighborhood of an ontology object: links with direction/cardinality and neighbor object summaries from the published ontology version.',
    inputSchema: {
      type: 'object',
      properties: {
        ontologyId: {
          type: 'string',
          description:
            'Published storage ID returned by /app/ontology/published/{applicationId}/{moduleId}/{slug}; not the semantic slug. Results are caller-filtered and may be truncated at 32 KiB.',
        },
        objectId: { type: 'string' },
        depth: { type: 'integer', minimum: 1, maximum: 2, description: 'Defaults to 1.' },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 200,
          description: 'Maximum neighbors; defaults to 50.',
        },
      },
      required: ['ontologyId', 'objectId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME,
    description:
      'Validate the merged ontology draft of a module (structure/reference/semantic graph/implementation/policy checks). Returns diagnostics sorted error→warning→info with stable codes (ONT-*) and optional autofix suggestions.',
    inputSchema: {
      type: 'object',
      properties: {
        applicationId: { type: 'string' },
        moduleId: { type: 'string' },
      },
      required: ['applicationId', 'moduleId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ONTOLOGY_DRIFT_TOOL_NAME,
    description:
      'Detect source drift for a module ontology draft: deleted tables/columns/relations/APIs (broken), column type or API version changes (stale), requirement section content changes (info-level). Diagnostics only; never modifies the ontology.',
    inputSchema: {
      type: 'object',
      properties: {
        applicationId: { type: 'string' },
        moduleId: { type: 'string' },
      },
      required: ['applicationId', 'moduleId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
    description:
      'List database resources already bound to the current application. Catalog discovery does not read tenant-wide resources or capture write baselines. If multiple resources are available, ask the user to select resourceId; read the selected context or preview before a database write.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME,
    description:
      'Stage the first native database ER design document only when the current application has no active tableDesign documents. Pass an actual moduleId, document name, optional workspace path and expectedNoDesignDocuments:true. This creates a reviewed empty V2 document stage with resources and tables empty; it does not select a database, save a document, create a table or execute DDL. Commit the returned original stage with artifact_commit, then independently read its exact fileId and select the saved document. The native commit atomically rechecks the complete application-wide candidate set and strict workspace revision; a stale discovery or existing document requires rediscovery. Preserve the original stage and operation receipt on unknown outcomes; never recreate or replay a write.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1 },
        moduleId: { type: 'string', minLength: 1 },
        path: { type: 'string', minLength: 1 },
        expectedNoDesignDocuments: { type: 'boolean', const: true },
      },
      required: ['name', 'moduleId', 'expectedNoDesignDocuments'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_READ_CONTEXT_TOOL_NAME,
    description:
      'Read selected table metadata and related references, or a compact catalog page with offset/limit (default 50, max 100; follow nextOffset). Paging cannot mix with table selectors or verification modes. columnsSource identifies columns; distinct editable draftColumns remain separate. For fresh native verificationLayer use draft (draft tableId) or metadata/physical (metadata tableId), with resourceId. Register complete intended /columns, /tableProperties, metadata /relations or physical /primaryKeys,/indexes,/importedKeys,/exportedKeys checks against the native target. For bounded three-layer differences and digests use compareLayers=true with resourceId, metadata tableId and draftTableId. Diagnostic reads do not prove publication or business behavior.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: { type: 'string' },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        verificationLayer: { type: 'string', enum: ['draft', 'metadata', 'physical'] },
        compareLayers: { type: 'boolean' },
        draftTableId: { type: 'string' },
        offset: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DICTIONARY_LIST_TOOL_NAME,
    description:
      'List data-dictionary catalogs visible to the current Locode application tenant. Returns catalog metadata only; use dictionary__read for entries.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogCode: { type: 'string' },
        catalogName: { type: 'string' },
        pageNo: { type: 'integer', minimum: 1 },
        pageSize: { type: 'integer', minimum: 1, maximum: 500 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DICTIONARY_READ_TOOL_NAME,
    description:
      'Read ordered entries for one exact Locode data-dictionary catalogCode from /res/dict/details/{catalogCode}.',
    inputSchema: {
      type: 'object',
      properties: { catalogCode: { type: 'string', minLength: 1 } },
      required: ['catalogCode'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DICTIONARY_CREATE_TOOL_NAME,
    description:
      'Preview or create a tenant-owned Locode data dictionary and associate it with the target application as a writable resource. Preview is the default; pass confirmWrite:true only after reviewing the normalized payload and diff. Tenant, catalog/data styles, audit fields, and application association are server-derived.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogCode: { type: 'string', minLength: 1 },
        catalogName: { type: 'string', minLength: 1 },
        catalogType: { type: 'string', enum: ['L', 'T'] },
        catalogDesc: { type: 'string' },
        entries: dictionaryEntriesSchema(true),
        confirmWrite: { type: 'boolean' },
      },
      required: ['catalogCode', 'catalogName', 'catalogType'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
    description:
      'Preview or safely update a tenant-owned Locode data dictionary. Entries are upserted by dataCode and omitted existing entries are preserved; this tool never deletes entries. Use dataStatus:F to disable an entry. Preview is the default; pass confirmWrite:true only after reviewing the merged payload and diff.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogCode: { type: 'string', minLength: 1 },
        catalogName: { type: 'string', minLength: 1 },
        catalogType: { type: 'string', enum: ['L', 'T'] },
        catalogDesc: { type: 'string' },
        entries: dictionaryEntriesSchema(false),
        confirmWrite: { type: 'boolean' },
      },
      required: ['catalogCode'],
      additionalProperties: false,
      anyOf: [
        { required: ['catalogName'] },
        { required: ['catalogType'] },
        { required: ['catalogDesc'] },
        { required: ['entries'] },
      ],
    },
  },
  {
    name: LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
    description:
      'Preview or update metadata-column generation/reference behavior for one selected table. It reads and merges each current column before PUT, validates dictionary references, and writes only with confirmWrite:true. Requires locode and locode-db Skills before confirmed writes.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: { type: 'string' },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        updates: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: {
            type: 'object',
            properties: {
              columnName: { type: 'string', minLength: 1 },
              autoCreateRule: {
                anyOf: [
                  { type: 'string', enum: ['N', 'C', 'F', 'U', 'S', 'A', 'O', 'W'] },
                  { type: 'null' },
                ],
              },
              autoCreateCondition: {
                anyOf: [{ type: 'string', enum: ['N', 'A'] }, { type: 'null' }],
              },
              autoCreateParam: { type: ['string', 'null'] },
              referenceType: {
                anyOf: [{ type: 'string', enum: ['0', '1', '2', '3', '4'] }, { type: 'null' }],
              },
              referenceData: { type: ['string', 'null'] },
              checkRuleId: { type: ['string', 'null'] },
              checkRuleParams: {
                anyOf: [
                  { type: 'object', additionalProperties: true },
                  { type: 'string' },
                  { type: 'null' },
                ],
              },
              sensitiveType: { type: ['string', 'null'] },
              lazyFetch: { type: ['boolean', 'null'] },
              mandatory: { type: ['boolean', 'null'] },
              columnComment: { type: ['string', 'null'] },
              fieldLabelName: { type: ['string', 'null'] },
            },
            required: ['columnName'],
            minProperties: 2,
            additionalProperties: false,
          },
        },
        confirmWrite: { type: 'boolean', default: false },
      },
      required: ['updates'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_READ_TABLE_DATA_TOOL_NAME,
    description:
      'Read a small page of metadata-backed backend table data by tableId/tableName for validation, preview data checks, or sample-driven API/page generation.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: { type: 'string' },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        query: { type: 'object', additionalProperties: true },
        pageNo: { type: 'number' },
        pageSize: { type: 'number' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_INSERT_TABLE_ROWS_TOOL_NAME,
    description:
      'Preview or insert rows into a metadata-backed backend table. Requires confirmWrite:true to write real data.',
    inputSchema: databaseRowsInputSchema('rows'),
  },
  {
    name: LOCODE_DB_UPDATE_TABLE_ROWS_TOOL_NAME,
    description:
      'Preview or update rows in a metadata-backed backend table by explicit primary-key objects. Requires confirmWrite:true to write real data.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: { type: 'string' },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        updates: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              pk: { type: 'object', additionalProperties: true },
              values: { type: 'object', additionalProperties: true },
            },
            required: ['pk', 'values'],
            additionalProperties: false,
          },
        },
        confirmWrite: { type: 'boolean' },
      },
      required: ['updates'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_DELETE_TABLE_ROWS_TOOL_NAME,
    description:
      'Preview or delete rows from a metadata-backed backend table by explicit primary-key objects. Requires confirmWrite:true to delete real data.',
    inputSchema: databaseRowsInputSchema('keys'),
  },
  {
    name: LOCODE_DB_SEED_MOCK_DATA_TOOL_NAME,
    description:
      'Preview or insert mock data into multiple metadata-backed tables. Uses metadata relations to order parent tables before children and can fill child foreign-key columns from _mockRef/_relationRefs. Requires confirmWrite:true to write real data.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tables: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              resourceId: { type: 'string' },
              tableId: { type: 'string' },
              tableName: { type: 'string' },
              tableKey: { type: 'string' },
              rows: { type: 'array', items: { type: 'object', additionalProperties: true } },
            },
            required: ['rows'],
            additionalProperties: false,
          },
        },
        confirmWrite: { type: 'boolean' },
      },
      required: ['tables'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
    description:
      'Preview or create a Locode ER table-structure draft, including optional NORMAL/UNIQUE indexes. Requires confirmWrite:true; independently reads saved intent. Draft save does not prove publication or constraint enforcement.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableName: { type: 'string' },
        tableLabelName: { type: 'string' },
        tableComment: { type: 'string' },
        columns: draftColumnsSchema(),
        indexes: DATABASE_DRAFT_INDEXES_SCHEMA,
        position: positionSchema(),
        confirmWrite: { type: 'boolean' },
      },
      required: ['tableName', 'tableLabelName', 'columns'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
    description:
      'Preview or replace complete columns and optional index definitions on an existing table draft. Supply expectedFingerprint from db_read_context tableContext.draftFingerprint, which is read from the complete native draft before editing; stale saves fail without overwrite. Physical codes are uppercase. Omitted indexes are preserved. Requires confirmWrite:true and independent readback. Publish preview adds missing indexes; conflicts fail without dropping physical indexes.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: { type: 'string' },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        expectedFingerprint: { type: 'string', minLength: 1 },
        columns: draftColumnsSchema(),
        indexes: DATABASE_DRAFT_INDEXES_SCHEMA,
        confirmWrite: { type: 'boolean' },
      },
      required: ['columns', 'expectedFingerprint'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
    description:
      'Preview SQL for publishing a Locode table-structure draft. This tool is read-only. When using tableId, pass the draft table ID (draftTableId) from db_read_context, not the metadataTableId; tableName may also select the draft.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: {
          type: 'string',
          description: 'Draft table ID (draftTableId) from db_read_context; not metadataTableId.',
        },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
    description:
      'Preview SQL and optionally publish a Locode table-structure draft to the real physical table. When using tableId, pass the draft table ID (draftTableId) from db_read_context, not the metadataTableId; tableName may also select the draft. To publish, set confirmPublish:true and pass fingerprint exactly as returned by the SQL preview; the server recomputes the preview and rejects missing or changed fingerprints before DDL. Optional acceptancePlan binds the exact progress_read native plan versions/digest; genuine host proof returns a reviewable progressStage without committing it. Stale binding or missing proof preserves the native result and never retries the operation.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableId: {
          type: 'string',
          description: 'Draft table ID (draftTableId) from db_read_context; not metadataTableId.',
        },
        tableName: { type: 'string' },
        tableKey: { type: 'string' },
        confirmPublish: { type: 'boolean' },
        acceptancePlan: acceptancePlanInputSchema,
        fingerprint: {
          type: 'string',
          minLength: 1,
          description: 'Exact fingerprint returned by the reviewed publish preview.',
        },
      },
      additionalProperties: false,
      allOf: [
        {
          if: { properties: { confirmPublish: { const: true } }, required: ['confirmPublish'] },
          then: { required: ['fingerprint'] },
        },
      ],
    },
  },
  {
    name: LOCODE_DB_REVERT_TABLE_TOOL_NAME,
    description:
      'Preview or restore a draft from metadata and the complete formal baseline. Never executes DDL. Requires the reviewed fingerprint and confirmWrite:true; draft-only tables are skipped.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        draftTableId: { type: 'string' },
        metadataTableId: { type: 'string' },
        fingerprint: { type: 'string' },
        confirmWrite: { type: 'boolean' },
      },
      required: ['resourceId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_SYNC_METADATA_TOOL_NAME,
    description:
      'Reverse-engineer physical tables into metadata and formal baselines without creating or overwriting drafts through /res/meta/syncTables. Requires confirmWrite:true to write metadata.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        tableNames: { type: 'array', minItems: 1, items: { type: 'string' } },
        confirmWrite: { type: 'boolean' },
      },
      required: ['tableNames'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_DB_SAVE_METADATA_RELATION_TOOL_NAME,
    description:
      'Preview or create/update a Locode metadata table relation. Requires confirmWrite:true to write /res/meta/relation.',
    inputSchema: {
      type: 'object',
      properties: {
        resourceId: { type: 'string' },
        relationId: { type: 'string' },
        relationName: { type: 'string' },
        parentTableId: { type: 'string' },
        parentTableName: { type: 'string' },
        childTableId: { type: 'string' },
        childTableName: { type: 'string' },
        referenceColumns: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              parentColumn: { type: 'string' },
              childColumn: { type: 'string' },
            },
            required: ['parentColumn', 'childColumn'],
            additionalProperties: false,
          },
        },
        relationComment: { type: 'string' },
        confirmWrite: { type: 'boolean' },
      },
      required: ['relationName', 'referenceColumns'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FILE_READ_TOOL_NAME,
    description:
      'Read a complete draft by fileId or path. Documents return source (Markdown) or parsed content (JSON); page/api/flow return editor JSON, react-page returns TSX and modules. ref retains identity/version metadata without a duplicate docContent body. A draft read is not publication or runtime acceptance evidence.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
        fileType: {
          type: 'string',
          enum: ['page', 'mobile', 'api', 'flow', 'react-page', 'md', 'db', 'ontology', 'document'],
        },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FILE_SEARCH_TOOL_NAME,
    description:
      'Search the complete workspace artifact catalog by id, name, path, route, module id or file type. Optional moduleId is an exact filter combined with query and fileType by AND; without it, search the current application catalog. Returns compact references without draft bodies; file_read retrieves content. Default 50, max 100; follow nextOffset while hasMore with the same filters. Stable ID order; restart if this live catalog changes. A partial page is not a complete task denominator.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string' },
        moduleId: {
          type: 'string',
          minLength: 1,
          pattern: '\\S',
          description: 'Exact native module ID; use context_get to select it. Not a module name.',
        },
        fileType: {
          type: 'string',
          enum: ['page', 'mobile', 'api', 'flow', 'react-page', 'md', 'db', 'ontology', 'document'],
        },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        offset: { type: 'integer', minimum: 0 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
    description:
      'Read one Locode Gateway API draft for node-derived test-case generation, including method/path, request root, node summaries, return node, and existing embedded tests. Use this context to cover static structure, normal requests, request parameter placement, list/detail response shape, negative parameter validation, and write lifecycle cleanup.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
    description:
      'Validate one Locode Gateway API draft statically as a test case source, checking graph structure, port handles, control-flow pairing, required node config, and legacy expressions without running backend data.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_SAVE_API_TEST_CASES_TOOL_NAME,
    description:
      'Save API test cases into an existing draft. content.kind is api (runtime) or api-static (graph checks); read_api_test_context supplies the actual method/path. Replaces source:ai cases of submitted kinds by default and preserves manual/preset cases. GET uses query, body-root POST/PUT/PATCH uses raw JSON body. Enabled mutation success cases require AI_TEST data and cleanupSteps. Negative cases must assert an error status or non-zero business code. Unknown fields and malformed nested values are rejected before backend IO.',
    inputSchema: {
      type: 'object',
      $defs: apiTestCaseDefinitions,
      properties: {
        fileId: { type: 'string' },
        replaceAiGenerated: { type: 'boolean' },
        cases: apiTestCasesSchema,
      },
      required: ['fileId', 'cases'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_API_SKELETON_TOOL_NAME,
    description:
      'Build a deterministic authoring-only Gateway API skeleton from one reviewed create work_order. Read locode and locode-api Skills first. Fresh authenticated native reads check application generation, actual module, target absence and reviewed dependency versions. Returns fixed reviewed identity/request metadata with start/end nodes and pending business logic; no business edges, native save, publication or runtime acceptance. Edit work orders are rejected.',
    inputSchema: {
      type: 'object',
      properties: { work_order: LOCODE_API_WRITER_WORK_ORDER_SCHEMA },
      required: ['work_order'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_API_READ_CONTRACT_CONTEXT_TOOL_NAME,
    description:
      'Read one Locode Gateway API draft with canonicalMetadata and infer request/response schemas from its nodes, request references, SQL, and database metadata. Inference is advisory, not a saved contract: review nodeSchemas, schemaSources, unresolvedNodes, and warnings before submitting explicit reviewedMetadata. Published documentation is derived by the backend from canonical fields.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_API_SAVE_CONTRACT_METADATA_TOOL_NAME,
    description:
      'Save explicitly reviewed canonical API contract metadata to the existing draft through its versioned workspace transaction, then independently read it back. Supply reviewedMetadata with at least one field. Omitted fields are preserved; supplied arrays/objects replace that complete field, []/{} or empty text clear it, and requestBody:null removes the request-body field. Preserves graph, identity, permissions, and other extProps. Does not publish, generate OpenAPI snapshots, or automatically accept inference/fakeData guesses. An explicit rejection is not an unknown write. For unknown receipt/readback, read the original draft and use artifact_commit with the reported stageId; never dispatch a fresh metadata save or replay a confirmed write.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        reviewedMetadata: {
          type: 'object',
          minProperties: 1,
          properties: {
            params: {
              type: 'array',
              description:
                'Reviewed non-body parameter descriptors, not debug defaults. paramIn permits only query/path/cookie/header. JSON body fields belong in requestBody.schema, never params. Each item uses paramName, type, required, description, etc.',
              items: {
                type: 'object',
                properties: {
                  paramName: { type: 'string', minLength: 1 },
                  paramIn: { type: 'string', enum: ['query', 'path', 'cookie', 'header'] },
                },
                required: ['paramName'],
                additionalProperties: true,
              },
            },
            requestBody: {
              type: ['object', 'null'],
              description:
                'Canonical request-body metadata such as contentType, schema, example; null explicitly clears it.',
              additionalProperties: true,
            },
            responses: {
              type: 'array',
              description:
                'Reviewed canonical response descriptors with string statusCode and optional contentType, schema, example, description.',
              items: {
                type: 'object',
                properties: { statusCode: { type: 'string', minLength: 1 } },
                required: ['statusCode'],
                additionalProperties: true,
              },
            },
            optDesc: { type: 'string' },
            fakeData: {
              type: 'string',
              description:
                'Explicit backend text value; supply JSON examples as JSON text. Empty text clears it. Never inferred into a contract.',
            },
          },
          additionalProperties: false,
        },
      },
      required: ['fileId', 'reviewedMetadata'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_READ_PAGE_TEST_CONTEXT_TOOL_NAME,
    description:
      'Read one Locode PageSchema draft for schema-derived page test-case generation, including component labels, forms, table columns, dialogs, Gateway call data/params keys, and existing embedded tests. Use this context to cover static structure, visibility, query/reset, table paging/sorting, modal/drawer flows, form validation/submission, delete confirmation, and Gateway payload assertions.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_VALIDATE_PAGE_STATIC_TOOL_NAME,
    description:
      'Validate one Locode PageSchema draft statically as a test case source, checking schema shape, component contracts, event placement, forms, tables, dialogs, gateway calls, and AntD compatibility without running backend requests.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        path: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_SAVE_PAGE_TEST_CASES_TOOL_NAME,
    description:
      'Save AI-generated page static and behavior test cases into dataStructure.tests for a PageSchema draft. By default replaces older source:ai cases of the same content kinds and preserves manual/preset cases. Page behavior cases must include valid steps; interaction steps need a locator, fill/select/check need value, and key assertion steps need expected data or another verifiable target.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        replaceAiGenerated: { type: 'boolean' },
        cases: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'object',
            properties: {
              caseId: { type: 'string' },
              name: { type: 'string' },
              enabled: { type: 'boolean' },
              tags: { type: 'array', items: { type: 'string' } },
              content: { type: 'object', additionalProperties: true },
            },
            required: ['name', 'content'],
            additionalProperties: false,
          },
        },
      },
      required: ['fileId', 'cases'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
    description:
      'Run saved Locode page/API test cases for one fileId or multiple targetIds, persist lastRun and Test Center stats, and return bounded structured failures for AI repair and rerun loops. API and static cases can run headlessly; page behavior cases require the editor Test Center runtime and are reported as unsupported in stdio headless mode. Optional acceptancePlan binds the exact progress_read native plan versions/digest; genuine host proof returns a reviewable progressStage without committing it. Stale binding or missing proof preserves the native result and never retries the operation.',
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        targetIds: { type: 'array', items: { type: 'string' } },
        activate: { type: 'boolean' },
        waitForCompletion: { type: 'boolean' },
        timeoutMs: { type: 'number' },
        acceptancePlan: acceptancePlanInputSchema,
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ARTIFACT_DIFF_TOOL_NAME,
    description:
      'Compare proposed page/api/flow JSON, Markdown plan/requirement files, or database tableDesign documents with fresh backend drafts without writing. Returns complete change counts, a bounded page of paths and typed value previews, and base/proposed SHA-256 comparison digests. Previews never contain full nested documents. Read needed source with file_read. An unavailable base returns changed:null, not a create decision. To continue a page, use nextOffset and all returned snapshot digests in artifact order; changed content requires restarting at offset 0. Comparison digests do not prove publication or runtime acceptance.',
    inputSchema: {
      ...artifactBatchInputSchema(),
      properties: {
        ...artifactBatchInputSchema().properties,
        offset: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        expectedSnapshots: {
          type: 'array',
          items: {
            type: 'object',
            properties: {
              baseDigest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
              proposedDigest: { type: 'string', pattern: '^[a-f0-9]{64}$' },
            },
            required: ['baseDigest', 'proposedDigest'],
            additionalProperties: false,
          },
        },
      },
    },
  },
  {
    name: LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
    description:
      'Validate Locode page/api/flow JSON, Markdown plans/notes (fileType: md, source text), database tableDesign JSON (fileType: db, docType: tableDesign), or explicitly confirmed react-page TSX without writing drafts. Returns supported structural issues plus contractAudit for applicable API/page/flow inputs; Live tableDesign validation checks canonical V2 columns and uses a native read-only gate for new/changed source identity, resource authorization and draft fingerprints. Exact unchanged source snapshots are preserved, not fresh proof. Offline ER proposals must not claim live source IDs; this does not create shared drafts or execute DDL. Use actual graph/metadata/page evidence to amend artifacts, then validate and diff again. For PageSchema file fields, prefer FileUpload.',
    inputSchema: artifactBatchInputSchema(),
  },
  {
    name: LOCODE_ARTIFACT_STAGE_TOOL_NAME,
    description:
      'Stage generated Locode page/api/flow JSON, Markdown plans/notes (fileType: md, source text, docType: plan or requirement), database tableDesign JSON (fileType: db, docType: tableDesign), or explicitly confirmed react-page TSX for review. Preserve existing fileId and docType when updating. This validates and stores a frozen review record and workspace revision, but does not write backend drafts. Known historical same-application internal module aliases are repaired to verified business ownership with a warning; new flows require a business module. For PageSchema upload fields, prefer FileUpload so no custom backend upload configuration is required.',
    inputSchema: artifactBatchInputSchema(),
  },
  {
    name: LOCODE_ARTIFACT_RESOLVE_UNCERTAIN_TOOL_NAME,
    description:
      'Resolve an already-dispatched uncertain artifact stage using its original frozen request. Default only reads the original native outcome; confirmResolve:true may ask the native transaction resolver to prove absence and permanently fence one new, unpublished API operation. This never commits, publishes, edits the frozen request/generation or replays the original write. Exact durable not-committed proof closes the old stage; any new intent requires fresh read/diff/review and a new stage. Unknown, unsupported or mismatched proof remains blocked. A lost resolver response permits only later receipt reads, never blind POST replay.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string', minLength: 1 },
        confirmResolve: { type: 'boolean', default: false },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
    description:
      'Commit a previously staged Locode artifact batch, including Markdown plans/notes and database tableDesign documents, within the user-authorized scope. This saves backend drafts/documents and workspace files; it does not publish runtime versions. On read-before-retry errors retain the frozen stage and read the original native operation receipt and file identity first. Reinvoking an uncertain stage reads its receipt without replaying a write; unknown or mismatched receipts stay blocked. On read-diff-restage errors preserve both versions, read and compare the latest draft, then stage the chosen content with the original fileId. Read back saved content with file_read (source for Markdown). Use gateway_run with mode: draft to test an API draft.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string' },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_GATEWAY_RUN_TOOL_NAME,
    description:
      "Run a Locode Gateway API for representative validation. Default published calls /dde/run/{fileId}; draft calls /dde/runDraft/{fileId} without publishing and requires development permission. Both can mutate data and ask for confirmation. Body methods first read that version's canonical contract and check root type/required body; this is not full schema or business validation. executionAttempted/failurePhase distinguish preflight from execution. status is actual HTTP status or null without a response; businessCode/failureKind are separate. data is the original response body, not an invented success envelope. Never replay an uncertain mutation blindly. Draft tests do not prove published permissions.",
    inputSchema: {
      type: 'object',
      properties: {
        fileId: { type: 'string' },
        method: { type: 'string', enum: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE'] },
        mode: {
          type: 'string',
          enum: ['published', 'draft'],
          description:
            'Default published. Use draft after committing an unpublished API; draft supports GET, POST, PUT and DELETE.',
        },
        query: { type: 'object' },
        requestValidation: {
          type: 'string',
          enum: ['contract', 'negative-test'],
          description:
            'Default contract rejects a declared root body type mismatch before execution. Use negative-test only for an intentional invalid-input probe; diagnostics remain failed and authorization still applies. Missing declarations remain not-declared, never a passed check.',
        },
        body: {
          description:
            'Raw JSON request value, serialized exactly once. For an object payload pass an object, not JSON text in a string. Strings are sent as JSON strings and are never automatically parsed. Check the submitted body type before changing the API when required fields appear missing.',
        },
      },
      required: ['fileId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
    description:
      'List workflow runtime instances from /flow/manager within the configured application, with optional backend query filters. The applicationId is supplied by the host; a different application identity is rejected.',
    inputSchema: { type: 'object', additionalProperties: true },
  },
  {
    name: LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
    description:
      'Read one workflow instance detail, graph, and node runtime information by flowInstId. Native instance identity/state live in instance.flowInst; the root flowInstId only echoes the request. Missing instance/nodes after a read failure are unknown evidence, not success.',
    inputSchema: {
      type: 'object',
      properties: {
        flowInstId: { type: 'string' },
      },
      required: ['flowInstId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME,
    description:
      'Read and verify one completed approval against the exact reviewed workflow version, node instance, independent reviewer/applicant and native business primary-key record. Uses authenticated native GET routes only; current application resource binding, published node mapping and metadata are reread before/after. Supports a single primitive metadata primary key, normal completion C and immediate rejection F with published approve.reject:end; routed/return rejection remains unverified. Missing, ambiguous, stale or denied reads remain unverified. Public inputs contain expectations and IDs, never proof/readback. Optional acceptancePlan binds an existing native plan and returns a reviewable progressStage without committing it. This does not approve, run, publish or change a business record.',
    inputSchema: approvalReadbackInputSchema,
  },
  {
    name: LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
    description: 'Read workflow runtime logs, warnings, node logs, or user logs for diagnosis.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['logs', 'warnings', 'node', 'user'] },
        flowInstId: { type: 'string' },
        nodeInstId: { type: 'string' },
        userCode: { type: 'string' },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_MENU_LIST_TOOL_NAME,
    description:
      'Read the complete editable O-module menu tree, including hidden menus, and the native opaque fingerprint from /app/module/menu/{applicationId}. Common C and application-entry A modules are excluded.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
  },
  {
    name: LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME,
    description:
      'Read current application roles, modules, API permission inventory, existing data scope codes, and optionally the complete M/A grant snapshot and fingerprint for one role. A menu grant does not grant API access. Includes current tenant general/application roles and the native public/anonymous roles.',
    inputSchema: {
      type: 'object',
      properties: { roleCode: { type: 'string', minLength: 1 } },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_PERMISSION_STAGE_TOOL_NAME,
    description:
      'Preview and durably stage explicit menu/API permission changes for one role, using the fingerprint from read_context. Does not grant permissions. Only selected targets change; all other grants are preserved. Granted APIs require an explicit native data scope: null/empty disables data-scope filtering, all is explicit unrestricted access, named codes use existing application data-scope definitions; revocation uses granted:false. Menu grants have no data scope. Review the stage before commit within the user-authorized permission scope.',
    inputSchema: {
      type: 'object',
      properties: {
        roleCode: { type: 'string', minLength: 1 },
        expectedFingerprint: { type: 'string', minLength: 1 },
        changes: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: {
            type: 'object',
            properties: {
              optApiId: { type: 'string', minLength: 1 },
              powerType: { type: 'string', enum: ['A', 'M'] },
              granted: { type: 'boolean' },
              optScopeCodes: { type: ['string', 'null'] },
            },
            required: ['optApiId', 'powerType', 'granted'],
            additionalProperties: false,
            allOf: [
              {
                if: { properties: { powerType: { const: 'A' }, granted: { const: true } } },
                then: {
                  required: ['optScopeCodes'],
                  properties: { optScopeCodes: { type: ['string', 'null'] } },
                },
              },
              {
                if: { properties: { powerType: { const: 'M' } } },
                then: { properties: { optScopeCodes: { type: 'null' } } },
              },
            ],
          },
        },
      },
      required: ['roleCode', 'expectedFingerprint', 'changes'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_PERMISSION_COMMIT_TOOL_NAME,
    description:
      'Apply one reviewed permission stage using the native atomic fingerprint/project-generation contract, then independently reread the complete role/application snapshot. Unknown results retain the stage: invoking it again only reads and never repeats PUT. A completed stage returns its original result. Status uncertain is unfinished; do not create another stage to bypass an unresolved write.',
    inputSchema: {
      type: 'object',
      properties: { stageId: { type: 'string', minLength: 1 } },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_MENU_VALIDATE_TOOL_NAME,
    description:
      'Validate a Locode menu operation batch without writing backend data. Supports create, update, delete, move, and sort.',
    inputSchema: menuBatchInputSchema(),
  },
  {
    name: LOCODE_MENU_STAGE_TOOL_NAME,
    description:
      'Validate and durably stage a menu operation batch with its exact native fingerprint and complete frozen before/after O-module directory, including hidden menus. Does not write backend data. Unselected module fields and configuration are preserved.',
    inputSchema: menuBatchInputSchema(),
  },
  {
    name: LOCODE_MENU_COMMIT_TOOL_NAME,
    description:
      'Commit one reviewed menu stage with a single native atomic fingerprint/project-generation PUT, then independently read the complete menu directory. A changed fingerprint rejects the original plan without rebasing. Unknown outcomes retain the stage: later calls only reread and never repeat PUT. Status uncertain is unfinished; do not bypass it with a new stage. Completed stages replay their saved result.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string', minLength: 1 },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FILE_TREE_LIST_TOOL_NAME,
    description:
      'Read a flat page of shared file tree nodes with directory/file ids, parent ids, paths and remote ids. Default 50, max 100. pathPrefix selects that exact path and descendants, not sibling prefixes. nodePage preserves total/matched counts and nextOffset. Continue with the same filters and expectedRevision from workspaceSync.revision; restart at offset 0 if the revision changes. A page without a match is not proof of absence until nextOffset is null.',
    inputSchema: {
      type: 'object',
      properties: {
        pathPrefix: { type: 'string' },
        offset: { type: 'integer', minimum: 0 },
        limit: { type: 'integer', minimum: 1, maximum: 100 },
        expectedRevision: { type: 'string', minLength: 1 },
      },
      additionalProperties: false,
    },
  },
  {
    name: LOCODE_FILE_OPERATION_VALIDATE_TOOL_NAME,
    description:
      'Validate a Locode file tree operation batch without writing backend data. Supports mkdir, rmdir, rename, move, and copy in sequential order. rmdir only removes empty directories.',
    inputSchema: fileOperationBatchInputSchema(),
  },
  {
    name: LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
    description:
      'Stage a Locode file tree operation batch for review. This validates and stores a durable stage, but does not write backend data. rmdir only removes empty directories.',
    inputSchema: fileOperationBatchInputSchema(),
  },
  {
    name: LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
    description:
      'Commit a previously staged Locode file tree operation batch to backend drafts and the shared fileTree manifest after user confirmation.',
    inputSchema: {
      type: 'object',
      properties: {
        stageId: { type: 'string' },
      },
      required: ['stageId'],
      additionalProperties: false,
    },
  },
] satisfies Array<{
  name: string;
  description: string;
  inputSchema: ToolInputSchema;
}>;

const APPLICATION_INDEPENDENT_TOOL_NAMES = new Set<string>([
  LOCODE_FLOW_LAYOUT_TOOL_NAME,
  LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME,
  LOCODE_APPLICATION_LIST_TOOL_NAME,
  LOCODE_SKILL_LIST_TOOL_NAME,
  LOCODE_SKILL_READ_TOOL_NAME,
  LOCODE_ID_GENERATE_TOOL_NAME,
]);

// These names are public contracts requested by the Locode Agent/MCP
// integration. Keep their complete MCP identifiers instead of applying the
// historical short-wire-name compatibility transform.
const EXACT_PUBLIC_TOOL_NAMES = new Set<string>([
  LOCODE_DB_STAGE_DESIGN_DOCUMENT_TOOL_NAME,
  LOCODE_API_SKELETON_TOOL_NAME,
  LOCODE_FLOW_VERIFY_APPROVAL_TOOL_NAME,
  LOCODE_MODULE_CREATE_TOOL_NAME,
  LOCODE_PERMISSION_READ_CONTEXT_TOOL_NAME,
  LOCODE_PERMISSION_STAGE_TOOL_NAME,
  LOCODE_PERMISSION_COMMIT_TOOL_NAME,
  LOCODE_PLAN_READ_TOOL_NAME,
  LOCODE_PLAN_STAGE_TOOL_NAME,
  LOCODE_RESEARCH_EXTRACT_TOOL_NAME,
  LOCODE_RESEARCH_FETCH_TOOL_NAME,
  LOCODE_RESEARCH_SEARCH_TOOL_NAME,
  LOCODE_RESEARCH_READ_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
]);

export const LOCODE_INTERNAL_TOOLS = LOCODE_BASE_TOOLS.map((tool) => {
  if (APPLICATION_INDEPENDENT_TOOL_NAMES.has(tool.name)) return tool;
  return {
    ...tool,
    description: `${tool.description} Pass applicationId explicitly when the MCP server has no legacy default application.`,
    inputSchema: withApplicationSelector(tool.inputSchema),
  };
});

export const LOCODE_TOOL_NAME_REGISTRY = LOCODE_INTERNAL_TOOLS.map((definition) => ({
  logicalId: legacyToolNameToLogicalId(definition.name),
  wireName: legacyToolNameToWireName(definition.name),
  legacyName: definition.name,
}));

const LEGACY_TOOL_NAME_BY_WIRE_NAME = new Map(
  LOCODE_TOOL_NAME_REGISTRY.map((entry) => [entry.wireName, entry.legacyName]),
);

export const LOCODE_ARTIFACT_TOOLS = LOCODE_INTERNAL_TOOLS.map((tool) => ({
  ...tool,
  name: legacyToolNameToWireName(tool.name),
  inputSchema: supportsExternalLocalFiles(tool.name)
    ? withExternalLocalFiles(tool.inputSchema)
    : tool.inputSchema,
}));

export const LOCODE_TOOLS = LOCODE_ARTIFACT_TOOLS;

export function resolveLegacyLocodeToolName(name: string): string {
  return LEGACY_TOOL_NAME_BY_WIRE_NAME.get(name) ?? name;
}

export function resolveLocodeToolWireName(name: string): string {
  return legacyToolNameToWireName(resolveLegacyLocodeToolName(name));
}

function legacyToolNameToWireName(name: string): string {
  if (EXACT_PUBLIC_TOOL_NAMES.has(name)) return name;
  const match = /^mcp__locode_([a-z0-9_]+)__([a-z0-9_]+)$/.exec(name);
  return match ? `${match[1]}_${match[2]}` : name;
}

function legacyToolNameToLogicalId(name: string): string {
  const match = /^mcp__locode_([a-z0-9_]+)__([a-z0-9_]+)$/.exec(name);
  return match ? `${match[1]}.${match[2]}` : name;
}

function withApplicationSelector(schema: ToolInputSchema): ToolInputSchema {
  return {
    ...schema,
    properties: {
      applicationId: {
        type: 'string',
        description:
          'Target Locode application id. Required unless LOCODE_APPLICATION_ID supplies a legacy default.',
      },
      ...(schema.properties ?? {}),
    },
  };
}

function databaseRowsInputSchema(rowsField: 'rows' | 'keys'): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      resourceId: { type: 'string' },
      tableId: { type: 'string' },
      tableName: { type: 'string' },
      tableKey: { type: 'string' },
      [rowsField]: {
        type: 'array',
        items: { type: 'object', additionalProperties: true },
      },
      confirmWrite: { type: 'boolean' },
    },
    required: [rowsField],
    additionalProperties: false,
  };
}

function dictionaryEntriesSchema(requireValue: boolean): Record<string, unknown> {
  return {
    type: 'array',
    items: {
      type: 'object',
      properties: {
        dataCode: { type: 'string', minLength: 1 },
        dataValue: { type: 'string', minLength: 1 },
        parentCode: { type: 'string' },
        extraCode: { type: 'string' },
        dataStatus: { type: 'string', enum: ['T', 'F'] },
        dataDesc: { type: 'string' },
        dataOrder: { type: 'integer' },
      },
      required: requireValue ? ['dataCode', 'dataValue'] : ['dataCode'],
      additionalProperties: false,
    },
  };
}

function draftColumnsSchema(): Record<string, unknown> {
  return {
    type: 'array',
    minItems: 1,
    items: {
      type: 'object',
      properties: {
        columnName: {
          type: 'string',
          minLength: 1,
          description: 'Physical column code; letters are automatically uppercased.',
        },
        fieldType: {
          type: 'string',
          enum: [...DATABASE_FIELD_TYPES],
          description: 'Common logical type. Use identity for auto-increment; list is unsupported.',
        },
      },
      required: ['columnName', 'fieldType'],
      additionalProperties: true,
    },
  };
}

function positionSchema(): Record<string, unknown> {
  return {
    type: 'object',
    properties: {
      x: { type: 'number' },
      y: { type: 'number' },
    },
    required: ['x', 'y'],
    additionalProperties: false,
  };
}

function artifactBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      artifacts: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            fileType: {
              type: 'string',
              enum: ['page', 'mobile', 'api', 'flow', 'react-page', 'md', 'db'],
            },
            fileId: { type: 'string' },
            expectedNodeRevision: { type: 'string', pattern: '^(0|[1-9][0-9]*)$' },
            expectedContentRevision: { type: 'string', pattern: '^(0|[1-9][0-9]*)$' },
            name: { type: 'string' },
            moduleId: { type: 'string' },
            docType: { type: 'string' },
            path: { type: 'string' },
            content: {
              type: 'object',
              description:
                'Structured artifact content. For react-page, supply page metadata here, including params (default values) and paramsSchema (map of parameter names to ContextValueSchema); source contains TSX. Omitted metadata is preserved on update.',
            },
            source: { type: 'string' },
            modules: { type: 'object', additionalProperties: { type: 'string' } },
            codePageUseCase: {
              type: 'string',
              enum: ['explicit-user-confirmed', 'json-impractical'],
            },
            deviationReason: { type: 'string' },
          },
          required: ['fileType'],
          additionalProperties: false,
          allOf: [
            {
              if: {
                properties: {
                  fileType: { type: 'string', enum: ['page', 'mobile', 'api', 'flow'] },
                },
                required: ['fileType'],
              },
              then: { required: ['content'] },
            },
            {
              if: {
                properties: { fileType: { type: 'string', enum: ['react-page', 'md'] } },
                required: ['fileType'],
              },
              then: { required: ['source'] },
            },
            {
              if: {
                properties: { fileType: { type: 'string', enum: ['db'] } },
                required: ['fileType'],
              },
              then: {
                required: ['content', 'docType'],
                properties: { docType: { type: 'string', const: 'tableDesign' } },
              },
            },
            {
              if: {
                properties: { docType: { type: 'string', const: 'tableDesign' } },
                required: ['docType'],
              },
              then: { properties: { fileType: { type: 'string', const: 'db' } } },
            },
          ],
        },
      },
    },
    required: ['artifacts'],
    additionalProperties: false,
  };
}

function supportsExternalLocalFiles(name: string): boolean {
  return (
    name === LOCODE_ARTIFACT_DIFF_TOOL_NAME ||
    name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME ||
    name === LOCODE_ARTIFACT_STAGE_TOOL_NAME
  );
}

function withExternalLocalFiles(schema: ToolInputSchema): ToolInputSchema {
  return {
    ...schema,
    properties: {
      ...(schema.properties ?? {}),
      localFiles: {
        type: 'array',
        minItems: 1,
        maxItems: 20,
        description:
          'Local Locode files below LOCODE_MCP_LOCAL_ARTIFACT_ROOT. Use this instead of artifacts when a client cannot reliably transmit a large JSON tool argument.',
        items: {
          type: 'object',
          properties: {
            path: { type: 'string', minLength: 1 },
            codePageUseCase: {
              type: 'string',
              enum: ['explicit-user-confirmed', 'json-impractical'],
              description: 'Required for .page.tsx files.',
            },
          },
          required: ['path'],
          additionalProperties: false,
        },
      },
    },
    ...(schema.required
      ? { required: schema.required.filter((field) => field !== 'artifacts') }
      : {}),
    oneOf: [
      { required: ['artifacts'], not: { required: ['localFiles'] } },
      { required: ['localFiles'], not: { required: ['artifacts'] } },
    ],
  };
}

function fileOperationBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      operations: {
        type: 'array',
        minItems: 1,
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['rename', 'move', 'copy', 'mkdir', 'rmdir'] },
            nodeId: { type: 'string' },
            path: { type: 'string' },
            newName: { type: 'string' },
            targetParentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            targetParentPath: { type: 'string' },
            afterNodeId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['operations'],
    additionalProperties: false,
  };
}

function menuBatchInputSchema(): ToolInputSchema {
  return {
    type: 'object',
    properties: {
      operations: {
        type: 'array',
        minItems: 1,
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            action: { type: 'string', enum: ['create', 'update', 'delete', 'move', 'sort'] },
            moduleId: { type: 'string' },
            moduleName: { type: 'string' },
            parentId: { anyOf: [{ type: 'string' }, { type: 'null' }] },
            pageCode: {
              type: ['string', 'null'],
              description: 'Exact page artifact ID; null or empty clears the existing binding.',
            },
            orderInd: { type: 'integer', minimum: 1, maximum: Number.MAX_SAFE_INTEGER },
            iconUri: { type: ['string', 'null'] },
            visible: { type: 'boolean' },
            index: { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER },
            orderedModuleIds: {
              type: 'array',
              items: { type: 'string' },
            },
            deviationReason: { type: 'string' },
          },
          required: ['action'],
          additionalProperties: false,
        },
      },
    },
    required: ['operations'],
    additionalProperties: false,
  };
}
