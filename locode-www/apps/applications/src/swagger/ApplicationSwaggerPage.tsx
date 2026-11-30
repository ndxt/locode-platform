import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useEffect, useRef, useState } from 'react';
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
  get query() {
    return applicationsText('queryParameter');
  },
  get path() {
    return applicationsText('pathParameter');
  },
  get header() {
    return applicationsText('requestHeader');
  },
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
    : applicationsText('notDeclared');
}

function getParameterTypeLabel(parameter: ApiDocParameter): string {
  const type =
    typeof parameter.type === 'string'
      ? parameter.type
      : Array.isArray(parameter.type) && parameter.type.every((item) => typeof item === 'string')
        ? parameter.type.join(' | ')
        : undefined;
  if (!type) return applicationsText('notDeclared');
  return typeof parameter.format === 'string' && parameter.format.trim()
    ? `${type} (${parameter.format})`
    : type;
}

function getParameterValues(parameter: ApiDocParameter) {
  const values: Array<{ label: string; value: string }> = [];
  if (Object.hasOwn(parameter, 'defaultValue')) {
    values.push({
      label: applicationsText('defaultValue'),
      value: formatParameterValue(parameter.defaultValue),
    });
  }
  if (Object.hasOwn(parameter, 'example')) {
    values.push({
      label: applicationsText('example'),
      value: formatParameterValue(parameter.example),
    });
  }
  if (Array.isArray(parameter.enum) && parameter.enum.length > 0) {
    values.push({
      label: applicationsText('allowedValues'),
      value: parameter.enum.map(formatParameterValue).join(' / '),
    });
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
  const locale = useCurrentLocale();
  const [reload, setReload] = useState(0);
  const refresh = (
    <Button onClick={() => setReload((value) => value + 1)}>
      {applicationsText('refreshMetadata')}
    </Button>
  );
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
            error:
              error instanceof Error
                ? error.message
                : applicationsText('swaggerDocumentationFailedToLoad'),
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [applicationId, reload, locale]);

  if (state.loading) {
    return (
      <main className="runtime-swagger-page">
        <Spin spinning description={applicationsText('loadingSwaggerDocumentation')}>
          <div className="runtime-swagger-spin" />
        </Spin>
      </main>
    );
  }
  if (state.error) {
    return (
      <main className="runtime-swagger-page runtime-swagger-page-centered">
        <Result
          status="500"
          title={applicationsText('swaggerDocumentationFailedToLoad')}
          subTitle={state.error}
          extra={refresh}
        />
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
            title={applicationsText('noAPIDocumentationToDisplay')}
            subTitle={
              state.data?.totalApiCount === 0
                ? applicationsText('thePublishedDocumentCatalogIsEmptyDraft')
                : applicationsText('thePublishedCatalogHasNoHTTPAPIs')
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
          {applicationName
            ? `${applicationName} Swagger`
            : applicationsText('swaggerDocumentation')}
        </Typography.Title>
        <Typography.Text type="secondary">
          {applicationsText('publishedApiCounts', {
            value0: state.data.swaggerApiCount,
            value1: state.data.totalApiCount,
            value2:
              state.data.failedApiCount > 0
                ? applicationsText('failedApiCount', { value0: state.data.failedApiCount })
                : '',
          })}
        </Typography.Text>
        {refresh}
      </div>
      <SwaggerWarnings data={state.data} />
      <SwaggerDocument groups={state.data.groups} />
    </main>
  );
}

function SwaggerWarnings({ data }: { data: ApplicationSwaggerLoadResult }) {
  useCurrentLocale();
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
      title={
        data.failedApiCount > 0
          ? applicationsText('someSwaggerDocumentationFailedToLoad')
          : applicationsText('swaggerDocumentationNotices')
      }
      showIcon
      type="warning"
    />
  );
}

function SwaggerDocument({ groups }: { groups: ApplicationSwaggerGroup[] }) {
  useCurrentLocale();
  return (
    <div className="runtime-swagger-doc">
      {groups.map((group, index) => (
        <details key={group.folderPath} className="runtime-swagger-group" open={index === 0}>
          <summary className="runtime-swagger-group-summary">
            <span>{group.folderPath}</span>
            <span className="runtime-swagger-group-count">
              {applicationsText('apiCount', { count: group.apis.length })}
            </span>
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

function PostmanDownload({ apiId }: { apiId: string }) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const pending = useRef<AbortController | null>(null);
  useEffect(() => () => pending.current?.abort(), [apiId]);

  async function download() {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setLoading(true);
    setError('');
    try {
      const collection = await client.request<{ info?: { _postman_id?: string }; item?: unknown }>(
        `/dde/meta/${encodeURIComponent(apiId)}/postman`,
        { cache: 'no-store', signal: controller.signal },
      );
      if (controller.signal.aborted) return;
      if (
        collection?.info?._postman_id !== apiId ||
        !Array.isArray(collection.item) ||
        collection.item.length !== 1
      ) {
        throw new Error(applicationsText('invalidPostmanCollection'));
      }
      const blob = new Blob([formatJson(collection)], { type: 'application/json' });
      const url = URL.createObjectURL(blob);
      try {
        const link = document.createElement('a');
        link.href = url;
        link.download = `api-${encodeURIComponent(apiId)}.postman_collection.json`;
        link.click();
      } finally {
        window.setTimeout(() => URL.revokeObjectURL(url), 0);
      }
    } catch (cause) {
      if (!controller.signal.aborted) {
        setError(
          cause instanceof Error ? cause.message : applicationsText('postmanDownloadFailed'),
        );
      }
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setLoading(false);
    }
  }

  return (
    <div>
      <Button size="small" loading={loading} onClick={download}>
        {applicationsText('downloadPostmanCollection')}
      </Button>
      {error && <Alert type="error" showIcon title={error} />}
    </div>
  );
}

function SwaggerOperationDetail({ api }: { api: ApplicationSwaggerApi }) {
  useCurrentLocale();
  const document = api.document;
  const warnings = [...new Set(api.warnings)];
  return (
    <div className="runtime-swagger-operation-detail">
      {document.optDesc ? <Typography.Paragraph>{document.optDesc}</Typography.Paragraph> : null}
      <dl className="runtime-swagger-operation-meta">
        <div>
          <dt>{applicationsText('aPIID')}</dt>
          <dd>{document.optApiId}</dd>
        </div>
        <div>
          <dt>{applicationsText('requestURL')}</dt>
          <dd>{getApiDocCallPath(document)}</dd>
        </div>
        {document.routeUrl ? (
          <div>
            <dt>{applicationsText('businessRoute')}</dt>
            <dd>{document.routeUrl}</dd>
          </div>
        ) : null}
      </dl>
      <PostmanDownload apiId={api.id} />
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
          title={applicationsText('aPIContractNotices')}
          showIcon
          type="warning"
        />
      ) : null}
      <section>
        <h4>{applicationsText('requestParameters')}</h4>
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
                <th>{applicationsText('parameterName')}</th>
                <th>{applicationsText('location')}</th>
                <th>{applicationsText('type')}</th>
                <th>{applicationsText('required')}</th>
                <th>{applicationsText('description')}</th>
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
                        {required
                          ? applicationsText('required')
                          : parameter.required === false
                            ? applicationsText('optional')
                            : applicationsText('notDeclared')}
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
                        {description || applicationsText('noDescription')}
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
                          <summary>{applicationsText('structureAndConstraints')}</summary>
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
          <p className="runtime-swagger-muted">{applicationsText('noRequestParameters')}</p>
        )}
      </section>
      <section>
        <h4>{applicationsText('requestBody')}</h4>
        {document.requestBody ? (
          <>
            {document.requestBody.description ? <p>{document.requestBody.description}</p> : null}
            {typeof document.requestBody.required === 'boolean' ? (
              <p>
                {document.requestBody.required
                  ? applicationsText('required')
                  : applicationsText('optional')}
              </p>
            ) : null}
            <MediaPreview source={document.requestBody} />
          </>
        ) : (
          <p className="runtime-swagger-muted">{applicationsText('noRequestBodyDeclared')}</p>
        )}
      </section>
      <section>
        <h4>{applicationsText('responses')}</h4>
        {document.responses.length === 0 ? (
          <p className="runtime-swagger-muted">{applicationsText('noResponseContractDeclared')}</p>
        ) : (
          <table className="runtime-swagger-table">
            <thead>
              <tr>
                <th>{applicationsText('statusCode')}</th>
                <th>{applicationsText('description')}</th>
                <th>{applicationsText('content')}</th>
              </tr>
            </thead>
            <tbody>
              {document.responses.map((response) => (
                <tr key={response.statusCode}>
                  <td>{response.statusCode}</td>
                  <td>{response.description || applicationsText('noDescription')}</td>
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
          <h4>{applicationsText('stubDataExampleDoesNotDescribeThe')}</h4>
          <pre className="runtime-swagger-code">{formatJson(document.fakeData)}</pre>
        </section>
      ) : null}
    </div>
  );
}

function MediaPreview({ source }: { source: ApiDocMedia }) {
  useCurrentLocale();
  const hasSchema = source.schema !== undefined;
  const hasExample = Object.hasOwn(source, 'example');
  const [mode, setMode] = useState<'schema' | 'example'>('schema');
  return (
    <div className="runtime-swagger-response-content">
      <Typography.Text type="secondary">
        {source.contentType || applicationsText('noMediaTypeDeclared')}
      </Typography.Text>
      {hasSchema ? (
        <div className="runtime-swagger-schema-preview">
          {hasExample ? (
            <div className="runtime-swagger-schema-toolbar">
              <Segmented
                aria-label={applicationsText('structureDisplayMode')}
                options={[
                  { label: 'Schema', value: 'schema' },
                  { label: applicationsText('example'), value: 'example' },
                ]}
                size="small"
                value={mode}
                onChange={(value) => setMode(value as 'schema' | 'example')}
              />
            </div>
          ) : (
            <Typography.Text type="secondary">{applicationsText('schema')}</Typography.Text>
          )}
          <pre className="runtime-swagger-code">
            {formatJson(mode === 'example' && hasExample ? source.example : source.schema)}
          </pre>
        </div>
      ) : hasExample ? (
        <pre className="runtime-swagger-code">{formatJson(source.example)}</pre>
      ) : (
        <p className="runtime-swagger-muted">
          {applicationsText('noContentStructureOrExampleDeclared')}
        </p>
      )}
    </div>
  );
}
