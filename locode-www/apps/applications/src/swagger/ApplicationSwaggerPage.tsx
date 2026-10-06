import { useEffect, useState } from 'react';
import { Alert, Button, Result, Segmented, Spin, Typography } from 'antd';
import { LocodeApiClient } from '../../../locode-shell/src/locode/client';
import { getApiDocCallPath } from './api-doc-view';
import type { ApiDocMedia, ApiDocParameter } from './api-doc-view';
import {
  loadApplicationSwaggerGroups,
  type ApplicationSwaggerApi,
  type ApplicationSwaggerGroup,
  type ApplicationSwaggerLoadResult,
} from './application-swagger';

const client = new LocodeApiClient();
const PARAMETER_LOCATION_LABELS: Record<string, string> = {
  query: '查询参数',
  path: '路径参数',
  header: '请求头',
  cookie: 'Cookie',
};
const PARAMETER_DISPLAY_FIELDS = new Set([
  'paramName',
  'paramIn',
  'required',
  'type',
  'format',
  'description',
  'defaultValue',
  'example',
  'enum',
]);

function formatJson(value: unknown): string {
  return JSON.stringify(value, null, 2) ?? String(value);
}

function formatParameterValue(value: unknown): string {
  return typeof value === 'string' ? value : formatJson(value);
}

function getParameterLocation(parameter: ApiDocParameter): string {
  return typeof parameter.paramIn === 'string'
    ? (PARAMETER_LOCATION_LABELS[parameter.paramIn] ?? parameter.paramIn)
    : '未声明';
}

function getParameterTypeLabel(parameter: ApiDocParameter): string {
  const type =
    typeof parameter.type === 'string'
      ? parameter.type
      : Array.isArray(parameter.type) && parameter.type.every((item) => typeof item === 'string')
        ? parameter.type.join(' | ')
        : undefined;
  if (!type) return '未声明';
  return typeof parameter.format === 'string' && parameter.format.trim()
    ? `${type} (${parameter.format})`
    : type;
}

function getParameterValues(parameter: ApiDocParameter) {
  const values: Array<{ label: string; value: string }> = [];
  if (Object.hasOwn(parameter, 'defaultValue')) {
    values.push({ label: '默认值', value: formatParameterValue(parameter.defaultValue) });
  }
  if (Object.hasOwn(parameter, 'example')) {
    values.push({ label: '示例', value: formatParameterValue(parameter.example) });
  }
  if (Array.isArray(parameter.enum) && parameter.enum.length > 0) {
    values.push({ label: '可选值', value: parameter.enum.map(formatParameterValue).join(' / ') });
  }
  return values;
}

export interface ApplicationSwaggerPageProps {
  applicationId: string;
  applicationName?: string | undefined;
}

export function ApplicationSwaggerPage({
  applicationId,
  applicationName,
}: ApplicationSwaggerPageProps) {
  const [reload, setReload] = useState(0);
  const refresh = <Button onClick={() => setReload((value) => value + 1)}>刷新元数据</Button>;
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
        if (!cancelled) setState({ loading: false, data });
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
  }, [applicationId, reload]);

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
        <Result status="500" title="Swagger 文档加载失败" subTitle={state.error} extra={refresh} />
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
            title="暂无可展示的接口文档"
            subTitle={
              state.data?.totalApiCount === 0
                ? '当前正式文档目录为空；草稿内容不会用于展示'
                : '当前正式目录中没有可展示的 HTTP 接口；请查看加载提示'
            }
            extra={refresh}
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
          {`正式元数据文档 ${state.data.swaggerApiCount} / ${state.data.totalApiCount} 个接口${
            state.data.failedApiCount > 0 ? `，${state.data.failedApiCount} 个接口异常` : ''
          }`}
        </Typography.Text>
        {refresh}
      </div>
      <SwaggerWarnings data={state.data} />
      <SwaggerDocument groups={state.data.groups} />
    </main>
  );
}

function SwaggerWarnings({ data }: { data: ApplicationSwaggerLoadResult }) {
  return data.warnings.length === 0 ? null : (
    <Alert
      className="runtime-swagger-warning"
      description={
        <ul className="runtime-swagger-warning-list">
          {data.warnings.map((warning) => (
            <li key={warning}>{warning}</li>
          ))}
        </ul>
      }
      title={data.failedApiCount > 0 ? '部分 Swagger 文档加载失败' : 'Swagger 文档加载提示'}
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
            {group.apis.map((api) => (
              <details
                key={api.id}
                className={`runtime-swagger-operation runtime-swagger-operation-${api.document.httpMethod.toLowerCase()}`}
              >
                <summary className="runtime-swagger-operation-summary">
                  <span className="runtime-swagger-method">{api.document.httpMethod}</span>
                  <span className="runtime-swagger-operation-title">{api.document.optName}</span>
                  <code className="runtime-swagger-operation-id">{api.document.optApiId}</code>
                </summary>
                <SwaggerOperationDetail api={api} />
              </details>
            ))}
          </div>
        </details>
      ))}
    </div>
  );
}

function SwaggerOperationDetail({ api }: { api: ApplicationSwaggerApi }) {
  const document = api.document;
  const warnings = [...new Set(api.warnings)];
  return (
    <div className="runtime-swagger-operation-detail">
      {document.optDesc ? <Typography.Paragraph>{document.optDesc}</Typography.Paragraph> : null}
      <dl className="runtime-swagger-operation-meta">
        <div>
          <dt>接口 ID</dt>
          <dd>{document.optApiId}</dd>
        </div>
        <div>
          <dt>调用地址</dt>
          <dd>{getApiDocCallPath(document)}</dd>
        </div>
        {document.routeUrl ? (
          <div>
            <dt>业务路由</dt>
            <dd>{document.routeUrl}</dd>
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
          title="接口合同提示"
          showIcon
          type="warning"
        />
      ) : null}
      <section>
        <h4>请求参数</h4>
        {document.parameters.length > 0 ? (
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
              {document.parameters.map((parameter, index) => {
                const values = getParameterValues(parameter);
                const description =
                  typeof parameter.description === 'string' ? parameter.description : '';
                const required = parameter.paramIn === 'path' || parameter.required === true;
                const constraints = Object.fromEntries(
                  Object.entries(parameter).filter(([key, value]) =>
                    key === 'required'
                      ? typeof value !== 'boolean' || parameter.paramIn === 'path'
                      : key === 'enum'
                        ? !Array.isArray(value) || value.length === 0
                        : !PARAMETER_DISPLAY_FIELDS.has(key),
                  ),
                );
                return (
                  <tr key={`${parameter.paramName}:${parameter.paramIn ?? index}`}>
                    <td>
                      <code className="runtime-swagger-parameter-name">{parameter.paramName}</code>
                    </td>
                    <td>{getParameterLocation(parameter)}</td>
                    <td>
                      <code className="runtime-swagger-parameter-type">
                        {getParameterTypeLabel(parameter)}
                      </code>
                    </td>
                    <td>
                      <span
                        className={`runtime-swagger-parameter-required ${required ? 'is-required' : 'is-optional'}`}
                      >
                        <span aria-hidden className="runtime-swagger-parameter-required-dot" />
                        {required ? '必填' : parameter.required === false ? '可选' : '未声明'}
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
                      {values.length > 0 ? (
                        <div className="runtime-swagger-parameter-constraints">
                          {values.map((item) => (
                            <span key={item.label}>
                              <strong>{item.label}：</strong>
                              {item.value}
                            </span>
                          ))}
                        </div>
                      ) : null}
                      {Object.keys(constraints).length > 0 ? (
                        <details>
                          <summary>结构与约束</summary>
                          <pre className="runtime-swagger-code">{formatJson(constraints)}</pre>
                        </details>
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
        <h4>请求体</h4>
        {document.requestBody ? (
          <>
            {document.requestBody.description ? <p>{document.requestBody.description}</p> : null}
            {typeof document.requestBody.required === 'boolean' ? (
              <p>{document.requestBody.required ? '必填' : '可选'}</p>
            ) : null}
            <MediaPreview source={document.requestBody} />
          </>
        ) : (
          <p className="runtime-swagger-muted">未声明请求体</p>
        )}
      </section>
      <section>
        <h4>响应</h4>
        {document.responses.length === 0 ? (
          <p className="runtime-swagger-muted">尚未声明响应合同</p>
        ) : (
          <table className="runtime-swagger-table">
            <thead>
              <tr>
                <th>状态码</th>
                <th>说明</th>
                <th>内容</th>
              </tr>
            </thead>
            <tbody>
              {document.responses.map((response) => (
                <tr key={response.statusCode}>
                  <td>{response.statusCode}</td>
                  <td>{response.description || '未填写说明'}</td>
                  <td>
                    <MediaPreview source={response} />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {document.fakeData !== undefined && document.fakeData !== null ? (
        <section>
          <h4>桩数据示例（不代表响应结构）</h4>
          <pre className="runtime-swagger-code">{formatJson(document.fakeData)}</pre>
        </section>
      ) : null}
    </div>
  );
}

function MediaPreview({ source }: { source: ApiDocMedia }) {
  const hasSchema = source.schema !== undefined;
  const hasExample = Object.hasOwn(source, 'example');
  const [mode, setMode] = useState<'schema' | 'example'>('schema');
  return (
    <div className="runtime-swagger-response-content">
      <Typography.Text type="secondary">{source.contentType || '未声明媒体类型'}</Typography.Text>
      {hasSchema ? (
        <div className="runtime-swagger-schema-preview">
          {hasExample ? (
            <div className="runtime-swagger-schema-toolbar">
              <Segmented
                aria-label="结构显示模式"
                options={[
                  { label: 'Schema', value: 'schema' },
                  { label: '示例', value: 'example' },
                ]}
                size="small"
                value={mode}
                onChange={(value) => setMode(value as 'schema' | 'example')}
              />
            </div>
          ) : (
            <Typography.Text type="secondary">Schema</Typography.Text>
          )}
          <pre className="runtime-swagger-code">
            {formatJson(mode === 'example' && hasExample ? source.example : source.schema)}
          </pre>
        </div>
      ) : hasExample ? (
        <pre className="runtime-swagger-code">{formatJson(source.example)}</pre>
      ) : (
        <p className="runtime-swagger-muted">尚未声明内容结构或示例</p>
      )}
    </div>
  );
}
