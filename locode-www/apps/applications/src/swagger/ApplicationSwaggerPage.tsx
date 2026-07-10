import { useEffect, useState } from 'react';
import { Alert, Result, Spin, Typography } from 'antd';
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

function getRequestBodySchema(operation: Record<string, unknown>): unknown {
  const requestBody = isRecord(operation.requestBody) ? operation.requestBody : undefined;
  const content = isRecord(requestBody?.content) ? requestBody.content : undefined;
  const jsonContent = isRecord(content?.['application/json'])
    ? content['application/json']
    : undefined;
  return isRecord(jsonContent?.schema) ? jsonContent.schema : undefined;
}

function getParameters(operation: Record<string, unknown>): Record<string, unknown>[] {
  return Array.isArray(operation.parameters) ? operation.parameters.filter(isRecord) : [];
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
                    <code className="runtime-swagger-path">{path}</code>
                    <span className="runtime-swagger-operation-title">
                      {getOperationSummary(api, operation)}
                    </span>
                  </summary>
                  <SwaggerOperationDetail operation={operation} />
                </details>
              )),
            )}
          </div>
        </details>
      ))}
    </div>
  );
}

function SwaggerOperationDetail({ operation }: { operation: Record<string, unknown> }) {
  const parameters = getParameters(operation);
  const requestBodySchema = getRequestBodySchema(operation);
  const responses = getResponses(operation);

  return (
    <div className="runtime-swagger-operation-detail">
      <section>
        <h4>Parameters</h4>
        {parameters.length > 0 ? (
          <table className="runtime-swagger-table">
            <thead>
              <tr>
                <th>Name</th>
                <th>In</th>
                <th>Required</th>
                <th>Schema</th>
              </tr>
            </thead>
            <tbody>
              {parameters.map((parameter, index) => (
                <tr key={`${String(parameter.name ?? index)}:${String(parameter.in ?? '')}`}>
                  <td>{String(parameter.name ?? '-')}</td>
                  <td>{String(parameter.in ?? '-')}</td>
                  <td>{parameter.required ? 'true' : 'false'}</td>
                  <td>
                    <code>{formatJson(parameter.schema ?? {})}</code>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p className="runtime-swagger-muted">No parameters</p>
        )}
      </section>

      <section>
        <h4>Request body</h4>
        {requestBodySchema ? (
          <pre className="runtime-swagger-code">{formatJson(requestBodySchema)}</pre>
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
            </tr>
          </thead>
          <tbody>
            {responses.map(([code, response]) => (
              <tr key={code}>
                <td>{code}</td>
                <td>{String(response.description ?? 'OK')}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
