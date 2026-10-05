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
  const runtime = useDesignRuntime(document);
  const compiledBody = React.useMemo(
    () => compileSchema(document.body, resolver) as CompiledNode | CompiledNode[],
    [document],
  );
  return (
    <div className="file-version-page" aria-label="页面历史版本预览">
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

export function FileVersionPreview({
  document,
  fileType,
}: {
  document: unknown;
  fileType: string;
}) {
  if (fileType === 'md') {
    if (typeof document !== 'string') throw new Error('Markdown 版本正文必须是文本');
    return (
      <div inert>
        <MarkdownDocumentPreview content={document} />
      </div>
    );
  }
  if (fileType === 'db' || fileType === 'ontology' || fileType === 'document') {
    return (
      <pre className="version-file-text" aria-label="设计文档只读预览">
        {JSON.stringify(document, null, 2)}
      </pre>
    );
  }
  const value = versionRecord(document);
  let preview: React.ReactNode;
  if (fileType === 'page' || fileType === 'mobile') {
    if (!value.body) throw new Error('页面版本缺少页面正文');
    preview = <PageVersionPreview document={value as unknown as PageSchema} />;
  } else if (fileType === 'flow') {
    preview = <FlowDefinitionView document={value as unknown as FlowDocumentSchema} />;
  } else if (fileType === 'api') {
    preview = <GatewayDefinitionView document={value as unknown as GatewayDocumentSchema} />;
  } else {
    throw new Error('此对象类型不支持版本预览');
  }
  return <div className="file-version-preview">{preview}</div>;
}
