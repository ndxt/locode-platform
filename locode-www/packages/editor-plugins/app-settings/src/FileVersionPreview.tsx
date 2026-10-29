import { isMarkdownDocType } from '@shenbi/editor-core';
import { createDisplayError } from '@shenbi/i18n/core';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import React from 'react';
import * as antd from 'antd';
import {
  antdResolver,
  compileSchema,
  Container,
  ShenbiPage,
  useDesignRuntime,
} from '@shenbi/engine';
import type { CompiledNode } from '@shenbi/engine';
import type { PageSchema } from '@shenbi/schema';
import { GatewayDefinitionView, type GatewayDocumentSchema } from '@shenbi/editor-plugin-gateway';
import { FlowDefinitionView, type FlowDocumentSchema } from '@shenbi/editor-plugin-workflow';
import { MarkdownDocumentPreview } from '@shenbi/editor-ui';
import { versionRecord } from './version-commands';
const resolver = antdResolver(antd);
resolver.register('Container', Container);
function PageVersionPreview({ document }: { document: PageSchema }) {
  useCurrentLocale();
  const runtime = useDesignRuntime(document);
  const compiledBody = React.useMemo(
    () => compileSchema(document.body, resolver) as CompiledNode | CompiledNode[],
    [document],
  );
  return (
    <div
      className="file-version-page"
      aria-label={i18n.t('fileVersion.pageHistoryPreview', { ns: 'pluginAppSettings' })}
    >
      <div inert style={{ pointerEvents: 'none' }}>
        <ShenbiPage
          schema={document}
          resolver={resolver}
          runtime={runtime}
          compiledBody={compiledBody}
          mode="design"
        />
      </div>
    </div>
  );
}
export function FileVersionPreview({ document, docType }: { document: unknown; docType: string }) {
  useCurrentLocale();
  if (isMarkdownDocType(docType)) {
    if (typeof document !== 'string')
      throw createDisplayError(() =>
        i18n.t('fileVersion.markdownMustBeText', { ns: 'pluginAppSettings' }),
      );
    return (
      <div inert>
        <MarkdownDocumentPreview content={document} />
      </div>
    );
  }
  if (docType === 'tableDesign' || docType === 'ontology' || docType === 'ontoCandidate') {
    return (
      <pre
        className="version-file-text"
        aria-label={i18n.t('fileVersion.documentReadOnlyPreview', { ns: 'pluginAppSettings' })}
      >
        {JSON.stringify(document, null, 2)}
      </pre>
    );
  }
  const value = versionRecord(document);
  let preview: React.ReactNode;
  if (docType === 'page' || docType === 'mobile') {
    if (!value.body)
      throw createDisplayError(() =>
        i18n.t('fileVersion.pageBodyMissing', { ns: 'pluginAppSettings' }),
      );
    preview = <PageVersionPreview document={value as unknown as PageSchema} />;
  } else if (docType === 'flow') {
    preview = <FlowDefinitionView document={value as unknown as FlowDocumentSchema} />;
  } else if (docType === 'api') {
    preview = <GatewayDefinitionView document={value as unknown as GatewayDocumentSchema} />;
  } else {
    throw createDisplayError(() =>
      i18n.t('fileVersion.previewUnsupported', { ns: 'pluginAppSettings' }),
    );
  }
  return <div className="file-version-preview">{preview}</div>;
}
