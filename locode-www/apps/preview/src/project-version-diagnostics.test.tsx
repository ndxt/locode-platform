import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  VersionDiagnostics,
  describeVersionSource,
  groupVersionDiagnostics,
} from '../../../packages/editor-plugins/app-settings/src/VersionDiagnostics';

afterEach(cleanup);

const source = {
  nodes: [
    { id: 'folder', name: '研发模块', type: 'directory' },
    {
      id: 'api-entry',
      parentId: 'folder',
      name: '提交申请.api.json',
      type: 'file',
      docType: 'api',
      remoteId: 'source-api',
    },
    {
      id: 'design-entry',
      parentId: 'folder',
      name: '业务数据库',
      type: 'file',
      docType: 'tableDesign',
      remoteId: 'source-design',
    },
  ],
  objects: [
    {
      objectKey: { kind: 'api', portableKey: 'api-portable-hash' },
      sourceKey: { optApiId: 'source-api' },
      definitions: [{ locations: [{ role: 'BODY', path: '研发模块/提交申请.api.json' }] }],
    },
    {
      objectKey: { kind: 'document', portableKey: 'design-portable-hash' },
      sourceKey: { docId: 'source-design' },
    },
    {
      objectKey: { kind: 'file-node', portableKey: 'node-portable-hash' },
      sourceKey: { id: 'design-entry' },
      definitions: [
        { locations: [{ role: 'BODY', path: '.locode/workspace-nodes.json', pointer: '/2' }] },
      ],
    },
    {
      objectKey: { kind: 'role', portableKey: 'role-power-portable-hash' },
      sourceKey: { roleCode: 'public', optApiId: 'source-api' },
      definitions: [
        {
          locations: [
            { role: 'BODY', path: '.locode/config/role/public/rolepower.json', pointer: '/0' },
          ],
        },
      ],
    },
    {
      objectKey: { kind: 'role', portableKey: 'module-role' },
      sourceKey: { roleCode: 'employee', moduleId: 'native-module' },
    },
  ],
};
const apiKey = { kind: 'api', sourceKey: { optApiId: 'source-api' } };

describe('version diagnostics', () => {
  it('merges the two API graphs only with the same real node and reference identity', () => {
    const row = {
      sourceKey: apiKey,
      code: 'import.reference.dependency_unbound',
      severity: 'WARN',
      message: '缺少绑定',
      referenceContext: {
        kind: 'api-reference',
        nodeId: 'node-3',
        referenceKind: 'catalog',
        referenceValue: 'A',
      },
    };
    const left = { ...row, referencePath: '$.dataOptDescJson.nodes[3].callParams.catalogCode' };
    const right = {
      ...row,
      referencePath: '$.schemaProps.gatewayEditorDocument.nodes[7].config.catalogCode',
    };
    expect(groupVersionDiagnostics([left, right])).toHaveLength(1);
    expect(
      groupVersionDiagnostics([
        left,
        { ...right, referenceContext: { ...row.referenceContext, referenceValue: 'B' } },
      ]),
    ).toHaveLength(2);
    expect(
      groupVersionDiagnostics([
        left,
        { ...right, requiredTargetKey: { kind: 'catalog', key: { catalogCode: 'B' } } },
      ]),
    ).toHaveLength(2);
    expect(
      groupVersionDiagnostics([
        { ...left, referenceContext: undefined },
        { ...right, referenceContext: undefined },
      ]),
    ).toHaveLength(2);
    render(<VersionDiagnostics source={source} value={[left, right]} />);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.queryByText(left.referencePath)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /引用位置（2 处）/ }));
    expect(screen.getByText(left.referencePath)).toBeVisible();
    expect(screen.getByText(right.referencePath)).toBeVisible();
  });

  it('groups workflow warnings by owner and station or rank, retaining all node paths', () => {
    const base = {
      sourceKey: { kind: 'flow', sourceKey: { flowCode: 'f1' } },
      severity: 'WARN',
      code: 'flow.assignee_missing',
      message: '岗位缺失',
    };
    const rows = [1, 2].map((index) => ({
      ...base,
      referenceContext: {
        kind: 'flow-assignee',
        roleType: 'GW',
        roleCode: 'S1',
        nodeId: `n${index}`,
        nodeName: `审批${index}`,
      },
      referencePath: `$.flowJsonDesc.nodeList[${index}].roleCode`,
    }));
    expect(
      groupVersionDiagnostics([
        ...rows,
        { ...rows[0], sourceKey: { kind: 'flow', sourceKey: { flowCode: 'f2' } } },
      ]),
    ).toHaveLength(2);
    render(<VersionDiagnostics value={rows} />);
    expect(screen.getAllByRole('alert')).toHaveLength(1);
    expect(screen.getByText('岗位：S1')).toBeVisible();
    fireEvent.click(screen.getByRole('button', { name: /引用位置（2 处）/ }));
    expect(screen.getByText(/审批1/, { selector: 'strong' })).toBeVisible();
    expect(screen.getByText(/审批2/, { selector: 'strong' })).toBeVisible();
  });
  it('suppresses only duplicate informational retention diagnostics with the same complete identity', () => {
    const sourceKey = {
      kind: 'resource-binding',
      key: { applicationId: 'A', resourceId: 'tableDesign' },
    };
    const duplicateCodes = [
      'application_preserved',
      'resource_binding_preserved',
      'singleton_context_preserved',
      'external_preserved',
    ];
    render(
      <VersionDiagnostics
        retention={{
          objects: [{ category: 'SOURCE_CONTEXT', reason: 'RESOURCE_BINDING_CONTEXT', sourceKey }],
        }}
        value={[
          ...duplicateCodes.map((code) => ({
            severity: 'INFO',
            code: `import.reference.${code}`,
            sourceKey,
            message: `重复${code}`,
          })),
          {
            severity: 'WARN',
            code: 'import.reference.external_preserved',
            sourceKey,
            message: '警告必须保留',
          },
          {
            severity: 'ERROR',
            code: 'import.reference.external_preserved',
            sourceKey,
            message: '错误必须保留',
          },
          { severity: 'INFO', code: 'other_notice', sourceKey, message: '其他信息保留' },
          {
            severity: 'INFO',
            code: 'import.reference.resource_binding_preserved',
            sourceKey: {
              kind: 'resource-binding',
              key: { applicationId: 'B', resourceId: 'tableDesign' },
            },
            message: '不同应用保留',
          },
          {
            severity: 'INFO',
            code: 'import.reference.resource_binding_preserved',
            sourceKey: { kind: 'resource-binding', key: { resourceId: 'tableDesign' } },
            message: '复合键不完整保留',
          },
        ]}
      />,
    );
    for (const code of duplicateCodes)
      expect(screen.queryByText(`重复${code}`)).not.toBeInTheDocument();
    for (const message of [
      '警告必须保留',
      '错误必须保留',
      '其他信息保留',
      '不同应用保留',
      '复合键不完整保留',
    ])
      expect(screen.getByText(message)).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(5);
  });

  it('collapses optional information while keeping warnings and blocking errors visible', () => {
    render(
      <VersionDiagnostics
        collapseInfo
        canExecute={false}
        value={[
          { severity: 'INFO', message: '正常映射已保留' },
          { severity: 'WARN', message: '运行时仍需验证' },
          { severity: 'ERROR', message: '请先解决目标冲突' },
        ]}
      />,
    );
    expect(screen.queryByText('正常映射已保留')).not.toBeInTheDocument();
    expect(screen.getByText('运行时仍需验证')).toBeVisible();
    expect(screen.getByText('请先解决目标冲突')).toBeVisible();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    fireEvent.click(screen.getByRole('button', { name: /信息提示（1 项）/ }));
    expect(screen.getByText('正常映射已保留')).toBeVisible();
  });

  it('locates role authorization by role code and actual API file rather than its config hash', () => {
    render(
      <VersionDiagnostics
        source={source}
        canExecute={false}
        value={[
          {
            severity: 'ERROR',
            code: 'import.reference.binding_unverified',
            sourceKey: { kind: 'role', sourceKey: { roleCode: 'public', optApiId: 'source-api' } },
            referencePath: '$',
            message: '目标绑定未通过综合核验',
          },
        ]}
      />,
    );
    expect(screen.getByText('角色授权 · public → 研发模块/提交申请.api.json')).toBeVisible();
    expect(screen.getByText('错误 · 阻断当前操作')).toBeVisible();
    expect(screen.getByText('位置：对象定义')).toBeVisible();
    expect(screen.getByText(/核对该角色与关联接口的目标绑定及所属模块后重新预检/)).toBeVisible();
    expect(screen.queryByText(/some-hash.config.json/)).not.toBeInTheDocument();
    const advanced = screen.getByText('高级诊断：代码与原生标识').closest('details')!;
    expect(advanced.open).toBe(false);
    expect(within(advanced).getByText(/import.reference.binding_unverified/)).toBeInTheDocument();
    expect(describeVersionSource(source, { kind: 'role', portableKey: 'module-role' }).name).toBe(
      'employee / moduleId: native-module',
    );
  });

  it('names a workspace entry from its real node and explains its link to the same content', () => {
    render(
      <VersionDiagnostics
        source={source}
        value={[
          {
            severity: 'INFO',
            code: 'import.reference.resource_binding_preserved',
            sourceKey: { kind: 'file-node', sourceKey: { id: 'design-entry' } },
            referencePath: '$.remoteId',
            message: '文件入口保持关联',
          },
        ]}
      />,
    );
    expect(screen.getByText('工作区文件入口 · 研发模块/业务数据库')).toBeVisible();
    expect(screen.getByText(/这是「研发模块\/业务数据库」在工作区文件树中的入口/)).toBeVisible();
    expect(screen.getByText('位置：$.remoteId')).toBeVisible();
    expect(screen.queryByText(/node-portable-hash|workspace-nodes.json/)).not.toBeInTheDocument();
    expect(
      describeVersionSource(source, { kind: 'file-node', portableKey: 'node-portable-hash' }).name,
    ).toBe('研发模块/业务数据库');
  });

  it('keeps different errors and paths visible while workflow version warnings clearly do not block', () => {
    render(
      <VersionDiagnostics
        source={source}
        canExecute={false}
        value={[
          {
            severity: 'ERROR',
            code: 'import.reference.dependency_unbound',
            sourceKey: apiKey,
            referencePath: '$.nodes[0].roleCode',
            message: '必要引用没有目标绑定',
          },
          {
            severity: 'ERROR',
            code: 'import.reference.native_adapter_uncovered',
            sourceKey: apiKey,
            referencePath: '$.nodes[1]',
            message: '原生上下文未覆盖',
          },
          {
            severity: 'WARN',
            code: 'import.reference.flow_start_version_preserved',
            sourceKey: apiKey,
            referencePath: '$.nodes[2].optParams.flowVersion',
            message: '保留指定流程版本',
          },
        ]}
      />,
    );
    expect(screen.getAllByRole('alert')).toHaveLength(3);
    expect(screen.getAllByText('错误 · 阻断当前操作')).toHaveLength(2);
    expect(screen.getByText('警告 · 不阻断')).toBeVisible();
    expect(screen.getByText('位置：$.nodes[0].roleCode')).toBeVisible();
    expect(screen.getByText('位置：$.nodes[1]')).toBeVisible();
    expect(screen.getByText(/可继续导入，流程版本原值保留/)).toBeVisible();
    expect(screen.getAllByText('接口 · 研发模块/提交申请.api.json')).toHaveLength(3);
  });

  it('distinguishes source reading from execution and resolves current sourceId diagnostics', () => {
    const { rerender } = render(
      <VersionDiagnostics
        source={source}
        sourceOnly
        value={[
          {
            severity: 'ERROR',
            code: 'snapshot.document_invalid',
            sourceId: 'source-design',
            message: '文档内容异常',
          },
        ]}
      />,
    );
    expect(screen.getByText('来源错误提示 · 不阻断读取，执行以预检为准')).toBeVisible();
    expect(screen.getByText('表结构设计 · 研发模块/业务数据库')).toBeVisible();
    rerender(
      <VersionDiagnostics
        canExecute={false}
        value={[
          {
            severity: 'ERROR',
            code: 'unknown_native_error',
            message: '真实操作错误',
          },
        ]}
      />,
    );
    expect(screen.getByText('错误 · 阻断当前操作')).toBeVisible();
    expect(screen.getByText('真实操作错误')).toBeVisible();
    expect(screen.getByText('对象 · 当前项目或操作')).toBeVisible();
  });

  it('uses an explicit diagnostic subject for the category and native id', () => {
    render(
      <VersionDiagnostics
        source={source}
        sourceOnly
        value={[
          {
            severity: 'ERROR',
            code: 'snapshot.resource_missing',
            objectKey: { kind: 'resource-binding', portableKey: 'binding-key' },
            sourceKey: { applicationId: 'P5r46zx8', resourceId: 'powerDepartment' },
            subject: { kind: 'catalog', key: { catalogCode: 'powerDepartment' } },
            message: '引用或分配的资源不存在。',
          },
          {
            severity: 'ERROR',
            code: 'snapshot.common_module_ambiguous',
            objectKey: { kind: 'application', portableKey: 'application-key' },
            sourceKey: { applicationId: 'P5r46zx8' },
            subject: {
              kind: 'module',
              key: {
                moduleIds: ['primary-common-module', 'secondary-common-module'],
              },
            },
            message: '项目存在多个通用模块。',
          },
        ]}
      />,
    );
    expect(screen.getByText('数据字典 · catalogCode: powerDepartment')).toBeVisible();
    expect(
      screen.getByText('通用模块 · moduleIds: primary-common-module, secondary-common-module'),
    ).toBeVisible();
    expect(screen.queryByText(/applicationId: P5r46zx8/)).not.toBeInTheDocument();
    const advanced = screen.getAllByText('高级诊断：代码与原生标识')[1]!.closest('details')!;
    expect(advanced.textContent).toContain('P5r46zx8');
  });

  it('uses the workspace document type as the concrete diagnostic category', () => {
    const typedSource = {
      nodes: [
        { id: 'requirement-entry', name: '需求说明', docType: 'requirement', remoteId: 'req' },
        { id: 'workspace-entry', name: '工作区', docType: 'workspace', remoteId: 'workspace' },
      ],
      objects: [
        {
          objectKey: { kind: 'document', portableKey: 'req' },
          sourceKey: { docId: 'req' },
        },
        {
          objectKey: { kind: 'document', portableKey: 'workspace' },
          sourceKey: { docId: 'workspace' },
        },
      ],
    };
    expect(
      describeVersionSource(typedSource, { kind: 'document', portableKey: 'req' }),
    ).toMatchObject({ kindName: '需求', name: '需求说明' });
    expect(
      describeVersionSource(typedSource, { kind: 'document', portableKey: 'workspace' }),
    ).toMatchObject({ kindName: '工作区配置', name: '工作区' });
  });

  it('uses the diagnostic subject document type before manifest inference', () => {
    render(
      <VersionDiagnostics
        sourceOnly
        value={[
          {
            severity: 'ERROR',
            code: 'snapshot.document_invalid',
            subject: {
              kind: 'document',
              key: { docId: 'missing-requirement', docType: 'requirement' },
            },
            message: '需求文档内容异常',
          },
        ]}
      />,
    );
    expect(screen.getByText('需求 · docId: missing-requirement')).toBeVisible();
  });

  it('gives rebinding an explicit confirmation action and preserves both native targets for review', () => {
    render(
      <VersionDiagnostics
        source={source}
        canExecute={false}
        value={[
          {
            severity: 'ERROR',
            code: 'rebind_confirmation_required',
            sourceKey: apiKey,
            previousTargetKey: { kind: 'api', sourceKey: { optApiId: 'old-api' } },
            targetKey: { kind: 'api', sourceKey: { optApiId: 'new-api' } },
            message: '需要确认新的关联',
          },
        ]}
      />,
    );
    expect(screen.getByText(/核对下方旧目标与新目标，确认重新绑定后重新预检/)).toBeVisible();
    const advanced = screen.getByText('高级诊断：代码与原生标识').closest('details')!;
    expect(advanced.textContent).toContain('old-api');
    expect(advanced.textContent).toContain('new-api');
  });
});
