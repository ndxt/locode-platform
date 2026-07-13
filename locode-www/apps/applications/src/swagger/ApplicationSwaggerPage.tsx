import { useEffect, useState } from 'react';
import { Alert, Result, Segmented, Spin, Typography } from 'antd';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import {
  loadApplicationSwaggerGroups,
  type ApplicationSwaggerApi,
  type ApplicationSwaggerGroup,
  type ApplicationSwaggerLoadResult,
} from './application-swagger';

const client = new LocodeApiClient();
const HTTP_METHODS = ['get', 'post', 'put', 'delete', 'patch', 'options', 'head'] as const;

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function isHttpMethod(method: string): boolean {
  return HTTP_METHODS.includes(method.toLowerCase() as (typeof HTTP_METHODS)[number]);
}

function getOperationEntries(api: ApplicationSwaggerApi) {
  return Object.entries(api.spec.paths).flatMap(([path, operations]) =>
    Object.entries(operations)
      .filter(([method, operation]) => isHttpMethod(method) && isRecord(operation))
      .map(([method, operation]) => ({
        path,
        method: method.toUpperCase(),
        operation: operation as Record<string, unknown>,
      })),
  );
}

function getOperationSummary(api: ApplicationSwaggerApi, operation: Record<string, unknown>) {
  return typeof operation.summary === 'string' && operation.summary.trim()
    ? operation.summary
    : api.name;
}

function getOperationId(api: ApplicationSwaggerApi, operation: Record<string, unknown>) {
  return typeof operation.operationId === 'string' && operation.operationId.trim()
    ? operation.operationId.trim()
    : api.id;
}

function getOperationString(operation: Record<string, unknown>, key: string): string | undefined {
  const value = operation[key];
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function getRequestBodySchema(
  operation: Record<string, unknown>,
): Record<string, unknown> | undefined {
  const requestBody = isRecord(operation.requestBody) ? operation.requestBody : undefined;
  const content = isRecord(requestBody?.content) ? requestBody.content : undefined;
  const preferred = isRecord(content?.['application/json'])
    ? content['application/json']
    : Object.values(content ?? {}).find(isRecord);
  return isRecord(preferred?.schema) ? preferred.schema : undefined;
}

function getParameters(operation: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(operation.parameters) ? operation.parameters.filter(isRecord) : [];
}

const PARAMETER_LOCATION_LABELS: Record<string, string> = {
  query: '查询参数',
  path: '路径参数',
  header: '请求头',
  cookie: 'Cookie',
};

function getParameterSchema(parameter: Record<string, unknown>): Record<string, unknown> {
  return isRecord(parameter.schema) ? parameter.schema : {};
}

function getParameterLocation(parameter: Record<string, unknown>): string {
  const location = typeof parameter.in === 'string' ? parameter.in.trim().toLowerCase() : '';
  return PARAMETER_LOCATION_LABELS[location] ?? (location || '未声明');
}

function getSchemaTypeLabel(schema: Record<string, unknown>, depth = 0): string {
  if (depth > 4) return 'object';
  if (Array.isArray(schema.oneOf) && schema.oneOf.length > 0) {
    return schema.oneOf
      .filter(isRecord)
      .map((item) => getSchemaTypeLabel(item, depth + 1))
      .filter(Boolean)
      .join(' | ');
  }
  if (typeof schema.$ref === 'string') {
    return schema.$ref.split('/').filter(Boolean).at(-1) ?? 'object';
  }
  const inferredType =
    typeof schema.type === 'string'
      ? schema.type
      : isRecord(schema.properties)
        ? 'object'
        : Array.isArray(schema.enum) && schema.enum.length > 0
          ? typeof schema.enum[0]
          : '';
  if (inferredType === 'array') {
    return `array<${isRecord(schema.items) ? getSchemaTypeLabel(schema.items, depth + 1) : 'any'}>`;
  }
  if (!inferredType) return '未声明';
  return typeof schema.format === 'string' && schema.format.trim()
    ? `${inferredType} (${schema.format.trim()})`
    : inferredType;
}

function formatParameterValue(value: unknown): string {
  if (typeof value === 'string') return value;
  if (typeof value === 'number' || typeof value === 'boolean') return String(value);
  return JSON.stringify(value);
}

function getParameterConstraints(schema: Record<string, unknown>) {
  const constraints: Array<{ label: string; value: string }> = [];
  if (schema.default !== undefined) {
    constraints.push({ label: '默认值', value: formatParameterValue(schema.default) });
  }
  if (schema.example !== undefined) {
    constraints.push({ label: '示例', value: formatParameterValue(schema.example) });
  }
  if (Array.isArray(schema.enum) && schema.enum.length > 0) {
    constraints.push({ label: '可选值', value: schema.enum.map(formatParameterValue).join(' / ') });
  }
  return constraints;
}

function getResponses(
  operation: Record<string, unknown>,
): Array<[string, Record<string, unknown>]> {
  return isRecord(operation.responses)
    ? Object.entries(operation.responses).filter(
        (entry): entry is [string, Record<string, unknown>] => isRecord(entry[1]),
      )
    : [];
}

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2);
}

function getSchemaExample(schema: Record<string, unknown>, depth = 0): unknown {
  if (depth > 8) return {};
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (Array.isArray(schema.enum) && schema.enum.length > 0) return schema.enum[0];
  if (Array.isArray(schema.oneOf) && isRecord(schema.oneOf[0])) {
    return getSchemaExample(schema.oneOf[0], depth + 1);
  }
  if (schema.type === 'array') {
    return [isRecord(schema.items) ? getSchemaExample(schema.items, depth + 1) : {}];
  }
  if (schema.type === 'object' || isRecord(schema.properties)) {
    const properties = isRecord(schema.properties) ? schema.properties : {};
    return Object.fromEntries(
      Object.entries(properties).map(([name, child]) => [
        name,
        isRecord(child) ? getSchemaExample(child, depth + 1) : null,
      ]),
    );
  }
  if (schema.format === 'binary') return '<binary>';
  if (schema.format === 'date') return '2026-01-01';
  if (schema.format === 'date-time') return '2026-01-01T00:00:00Z';
  if (schema.type === 'integer' || schema.type === 'number') return 0;
  if (schema.type === 'boolean') return true;
  if (schema.type === 'string') return 'string';
  return {};
}

function getOperationWarnings(
  api: ApplicationSwaggerApi,
  operation: Record<string, unknown>,
): string[] {
  const operationWarnings = Array.isArray(operation['x-locode-warnings'])
    ? operation['x-locode-warnings'].filter(
        (warning): warning is string => typeof warning === 'string' && Boolean(warning.trim()),
      )
    : [];
  return [...new Set([...api.warnings, ...operationWarnings].map(formatInferenceWarning))];
}

function formatInferenceWarning(warning: string): string {
  if (warning === '未配置 response 结构，Swagger 响应使用通用 object schema。') {
    return '响应字段结构未能推导，当前文档使用通用 object 占位；接口运行不受影响，但无法展示返回字段。';
  }
  return warning;
}

function getResponseContent(
  response: Record<string, unknown>,
): Array<{ contentType: string; schema: Record<string, unknown> }> {
  const content = isRecord(response.content) ? response.content : {};
  return Object.entries(content).flatMap(([contentType, mediaType]) => {
    if (!isRecord(mediaType) || !isRecord(mediaType.schema)) return [];
    return [{ contentType, schema: mediaType.schema }];
  });
}

export interface ApplicationSwaggerPageProps {
  applicationId: string;
  applicationName?: string | undefined;
}

export function ApplicationSwaggerPage({
  applicationId,
  applicationName,
}: ApplicationSwaggerPageProps) {
  const [state, setState] = useState<{
    loading: boolean;
    data?: ApplicationSwaggerLoadResult;
    error?: string;
  }>({ loading: true });

  useEffect(() => {
    let cancelled = false;
    setState({ loading: true });
    void loadApplicationSwaggerGroups(client, applicationId)
      .then((data) => {
        if (!cancelled) {
          setState({ loading: false, data });
        }
      })
      .catch((error) => {
        if (!cancelled) {
          setState({
            loading: false,
            error: error instanceof Error ? error.message : 'Swagger 文档加载失败',
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applicationId]);

  if (state.loading) {
    return (
      <main className="runtime-swagger-page">
        <Spin spinning description="Swagger 文档加载中...">
          <div className="runtime-swagger-spin" />
        </Spin>
      </main>
    );
  }

  if (state.error) {
    return (
      <main className="runtime-swagger-page runtime-swagger-page-centered">
        <Result status="500" title="Swagger 文档加载失败" subTitle={state.error} />
      </main>
    );
  }

  if (!state.data || state.data.swaggerApiCount === 0) {
    return (
      <main className="runtime-swagger-page runtime-swagger-page-empty">
        {state.data ? <SwaggerWarnings data={state.data} /> : null}
        <div className="runtime-swagger-empty-result">
          <Result
            status="info"
            title="暂无 Swagger 文档"
            subTitle="当前应用还没有写入 Swagger 的接口"
          />
        </div>
      </main>
    );
  }

  return (
    <main className="runtime-swagger-page">
      <div className="runtime-swagger-summary">
        <Typography.Title level={3} className="runtime-swagger-title">
          {applicationName ? `${applicationName} Swagger` : 'Swagger 文档'}
        </Typography.Title>
        <Typography.Text type="secondary">
          {`已生成 ${state.data.swaggerApiCount} / ${state.data.totalApiCount} 个接口文档${
            state.data.failedApiCount > 0 ? `，${state.data.failedApiCount} 个接口异常` : ''
          }`}
        </Typography.Text>
      </div>
      <SwaggerWarnings data={state.data} />
      <SwaggerDocument groups={state.data.groups} />
    </main>
  );
}

function SwaggerWarnings({ data }: { data: ApplicationSwaggerLoadResult }) {
  if (data.warnings.length === 0) {
    return null;
  }
  return (
    <Alert
      className="runtime-swagger-warning"
      description={
        <ul className="runtime-swagger-warning-list">
          {data.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      }
      message={data.failedApiCount > 0 ? '部分 Swagger 文档加载失败' : 'Swagger 文档加载提示'}
      showIcon
      type="warning"
    />
  );
}

function SwaggerDocument({ groups }: { groups: ApplicationSwaggerGroup[] }) {
  return (
    <div className="runtime-swagger-doc">
      {groups.map((group, index) => (
        <details key={group.folderPath} className="runtime-swagger-group" open={index === 0}>
          <summary className="runtime-swagger-group-summary">
            <span>{group.folderPath}</span>
            <span className="runtime-swagger-group-count">{group.apis.length} 个接口</span>
          </summary>
          <div className="runtime-swagger-group-body">
            {group.apis.flatMap((api) =>
              getOperationEntries(api).map(({ path, method, operation }) => (
                <details
                  key={`${api.id}:${method}:${path}`}
                  className={`runtime-swagger-operation runtime-swagger-operation-${method.toLowerCase()}`}
                >
                  <summary className="runtime-swagger-operation-summary">
                    <span className="runtime-swagger-method">{method}</span>
                    <span className="runtime-swagger-operation-title">
                      {getOperationSummary(api, operation)}
                    </span>
                    <code className="runtime-swagger-operation-id">
                      {getOperationId(api, operation)}
                    </code>
                  </summary>
                  <SwaggerOperationDetail api={api} path={path} operation={operation} />
                </details>
              )),
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function SwaggerOperationDetail({
  api,
  path,
  operation,
}: {
  api: ApplicationSwaggerApi;
  path: string;
  operation: Record<string, unknown>;
}) {
  const parameters = getParameters(operation);
  const requestBodySchema = getRequestBodySchema(operation);
  const responses = getResponses(operation);
  const warnings = getOperationWarnings(api, operation);
  const businessRoute = getOperationString(operation, 'x-locode-route-url');

  return (
    <div className="runtime-swagger-operation-detail">
      <dl className="runtime-swagger-operation-meta">
        <div>
          <dt>接口 ID</dt>
          <dd>{getOperationId(api, operation)}</dd>
        </div>
        <div>
          <dt>调用地址</dt>
          <dd>{path}</dd>
        </div>
        {businessRoute ? (
          <div>
            <dt>业务路由</dt>
            <dd>{businessRoute}</dd>
          </div>
        ) : null}
      </dl>
      {warnings.length > 0 ? (
        <Alert
          className="runtime-swagger-operation-warning"
          description={
            <ul className="runtime-swagger-warning-list">
              {warnings.map((warning) => (
                <li key={warning}>{warning}</li>
              ))}
            </ul>
          }
          message="结构推导提示"
          showIcon
          type="warning"
        />
      ) : null}
      <section>
        <h4>请求参数</h4>
        {parameters.length > 0 ? (
          <table className="runtime-swagger-table runtime-swagger-parameter-table">
            <colgroup>
              <col className="runtime-swagger-parameter-name-column" />
              <col className="runtime-swagger-parameter-location-column" />
              <col className="runtime-swagger-parameter-type-column" />
              <col className="runtime-swagger-parameter-required-column" />
              <col />
            </colgroup>
            <thead>
              <tr>
                <th>参数名</th>
                <th>位置</th>
                <th>类型</th>
                <th>必填</th>
                <th>说明</th>
              </tr>
            </thead>
            <tbody>
              {parameters.map((parameter, index) => {
                const schema = getParameterSchema(parameter);
                const required = parameter.required === true || parameter.in === 'path';
                const description =
                  (typeof parameter.description === 'string' && parameter.description.trim()) ||
                  (typeof schema.description === 'string' && schema.description.trim()) ||
                  '';
                const constraints = getParameterConstraints(schema);
                return (
                  <tr key={`${String(parameter.name ?? index)}:${String(parameter.in ?? '')}`}>
                    <td>
                      <code className="runtime-swagger-parameter-name">
                        {String(parameter.name ?? '-')}
                      </code>
                    </td>
                    <td>{getParameterLocation(parameter)}</td>
                    <td>
                      <code className="runtime-swagger-parameter-type">
                        {getSchemaTypeLabel(schema)}
                      </code>
                    </td>
                    <td>
                      <span
                        className={`runtime-swagger-parameter-required ${
                          required ? 'is-required' : 'is-optional'
                        }`}
                      >
                        <span aria-hidden className="runtime-swagger-parameter-required-dot" />
                        {required ? '必填' : '可选'}
                      </span>
                    </td>
                    <td>
                      <div
                        className={
                          description
                            ? 'runtime-swagger-parameter-description'
                            : 'runtime-swagger-parameter-description is-empty'
                        }
                      >
                        {description || '未填写说明'}
                      </div>
                      {constraints.length > 0 ? (
                        <div className="runtime-swagger-parameter-constraints">
                          {constraints.map((constraint) => (
                            <span key={constraint.label}>
                              <strong>{constraint.label}：</strong>
                              {constraint.value}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : (
          <p className="runtime-swagger-muted">无请求参数</p>
        )}
      </section>

      <section>
        <h4>Request body</h4>
        {requestBodySchema ? (
          <SchemaPreview schema={requestBodySchema} />
        ) : (
          <p className="runtime-swagger-muted">No request body</p>
        )}
      </section>

      <section>
        <h4>Responses</h4>
        <table className="runtime-swagger-table">
          <thead>
            <tr>
              <th>Code</th>
              <th>Description</th>
              <th>Content</th>
            </tr>
          </thead>
          <tbody>
            {responses.map(([code, response]) => (
              <tr key={code}>
                <td>{code}</td>
                <td>{String(response.description ?? 'OK')}</td>
                <td>
                  {getResponseContent(response).map(({ contentType, schema }) => (
                    <div key={contentType} className="runtime-swagger-response-content">
                      <Typography.Text type="secondary">{contentType}</Typography.Text>
                      <SchemaPreview schema={schema} />
                    </div>
                  ))}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}

function SchemaPreview({ schema }: { schema: Record<string, unknown> }) {
  const [mode, setMode] = useState<'example' | 'schema'>('example');
  return (
    <div className="runtime-swagger-schema-preview">
      <div className="runtime-swagger-schema-toolbar">
        <Segmented
          aria-label="结构显示模式"
          options={[
            { label: 'Example Value', value: 'example' },
            { label: 'Schema', value: 'schema' },
          ]}
          size="small"
          value={mode}
          onChange={(value) => setMode(value as 'example' | 'schema')}
        />
      </div>
      <pre className="runtime-swagger-code">
        {formatJson(mode === 'example' ? getSchemaExample(schema) : schema)}
      </pre>
    </div>
  );
}
