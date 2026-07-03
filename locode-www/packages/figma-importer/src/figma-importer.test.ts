import { describe, expect, it } from 'vitest';
import {
  collectFigmaAssetTargets,
  convertFigmaToPageSchema,
  parseFigmaImportPackage,
  parseFigmaUrl,
} from './index';
import { sampleFigmaAdminPage } from './fixtures';

const FIGMA_IMPORT_ZIP_BASE64 =
  'UEsDBBQAAAAIAHyv4lxFXULeqAAAAAcBAAARAAAAZmlnbWEtaW1wb3J0Lmpzb259zbEKgzAQBuBXkZsdNDiUbCp2ailI6VI6pElIQjURE21F8u6NbdGty3H/8XPfDJq0HDDk1nIXdYQ+iOAQAzN0aLl2gGdQLBQSnIbzr10SPRIbspu6Je/r/FiFSO7WNIPjhRk0U1oU5rU8CCOJYfrMp2JOAk6TsEuuhAzELvExUKka1nMN+LqSaCMPRpho5NSZfnMvVXk+1X/h9CunaKVRtsko8/7m/RtQSwMEFAAAAAgAfK/iXExbkOdtAAAAgQAAABQAAABhc3NldHMvbWFuaWZlc3QuanNvbiWLzQrCMBCE32WuBluDp7yBd28iEsiSLJq0uKFaSt+9m/Y0883Pgom+wkOBuxh4EaoC91jw5hLgUIZAMLvcGvfOKo6+JoVj3vUve5Ypap45030eSTvOPlKn8emfP1r9OLSPvRok4phq8+tz3QBQSwMEFAAAAAgAfK/iXNu0iQZAAAAARQAAAA4AAABhc3NldHMvMF8yLnN2Z7MpLktXqMjNySu2VcooKSmw0tcvLy/XKzfWyy9K1zcyMDDQB6pQUijPTCnJsFUyMlFSyEjNTM8oAbPtbECydgBQSwECFAAUAAAACAB8r+JcRV1C3qgAAAAHAQAAEQAAAAAAAAAAAAAAAAAAAAAAZmlnbWEtaW1wb3J0Lmpzb25QSwECFAAUAAAACAB8r+JcTFuQ520AAACBAAAAFAAAAAAAAAAAAAAAAADXAAAAYXNzZXRzL21hbmlmZXN0Lmpzb25QSwECFAAUAAAACAB8r+Jc27SJBkAAAABFAAAADgAAAAAAAAAAAAAAAAB2AQAAYXNzZXRzLzBfMi5zdmdQSwUGAAAAAAMAAwC9AAAA4gEAAAAA';

function decodeBase64Zip(value: string): Uint8Array {
  return Uint8Array.from(Buffer.from(value, 'base64'));
}

describe('parseFigmaUrl', () => {
  it('extracts file keys from Figma design links', () => {
    expect(parseFigmaUrl('https://www.figma.com/design/abcDEF123456/My-Design')).toEqual({
      fileKey: 'abcDEF123456',
    });
    expect(parseFigmaUrl('https://www.figma.com/file/xyz789/File-Name')).toEqual({
      fileKey: 'xyz789',
    });
  });

  it('normalizes node ids from Figma URLs', () => {
    expect(
      parseFigmaUrl('https://www.figma.com/design/abcDEF123456/My-Design?node-id=12-34&m=dev'),
    ).toEqual({
      fileKey: 'abcDEF123456',
      nodeId: '12:34',
    });
    expect(
      parseFigmaUrl('https://figma.com/design/abcDEF123456/My-Design?node-id=12%3A34'),
    ).toEqual({
      fileKey: 'abcDEF123456',
      nodeId: '12:34',
    });
  });

  it('rejects non-Figma links and links without a file key', () => {
    expect(() => parseFigmaUrl('https://example.com/design/abcDEF123456')).toThrowError(/Figma/i);
    expect(() => parseFigmaUrl('not a url')).toThrowError(/Figma/i);
    expect(() => parseFigmaUrl('https://www.figma.com/files/team/123')).toThrowError(/Figma/i);
  });
});

describe('collectFigmaAssetTargets', () => {
  it('collects vector nodes and image fills for pixel imports', () => {
    const result = collectFigmaAssetTargets(
      {
        id: '1:1',
        name: 'Root',
        type: 'FRAME',
        children: [
          {
            id: '1:2',
            name: 'Logo',
            type: 'VECTOR',
            fills: [{ type: 'SOLID' }],
          },
          {
            id: '1:3',
            name: 'Photo',
            type: 'RECTANGLE',
            fills: [{ type: 'IMAGE', imageRef: 'image-ref-1' }],
          },
          {
            id: '1:4',
            name: 'Hidden icon',
            type: 'VECTOR',
            visible: false,
          },
          {
            id: '1:5',
            name: 'Text',
            type: 'TEXT',
            fills: [{ type: 'IMAGE', imageRef: 'image-ref-1' }],
          },
        ],
      },
      'pixel',
    );

    expect(result).toEqual({
      nodeIds: ['1:2'],
      imageRefs: ['image-ref-1'],
    });
  });

  it('does not collect rendered node assets for editable imports', () => {
    expect(
      collectFigmaAssetTargets(
        {
          id: '1:1',
          type: 'FRAME',
          children: [{ id: '1:2', type: 'VECTOR' }],
        },
        'editable',
      ),
    ).toEqual({
      nodeIds: [],
      imageRefs: [],
    });
  });
});

describe('convertFigmaToPageSchema', () => {
  it('maps vertical auto-layout frames to editable Container nodes', () => {
    const result = convertFigmaToPageSchema({
      name: 'Dashboard shell',
      document: {
        id: '0:1',
        name: 'Dashboard shell',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        itemSpacing: 16,
        paddingLeft: 24,
        paddingRight: 24,
        paddingTop: 20,
        paddingBottom: 20,
        fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 0.98 }, opacity: 1 }],
        children: [
          {
            id: '0:2',
            name: 'Page title',
            type: 'TEXT',
            characters: '工作台首页',
            style: { fontSize: 24, fontWeight: 600 },
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(result.schema.name).toBe('Dashboard shell');
    expect(root).toMatchObject({
      id: 'figma-0-1',
      component: 'Container',
      props: {
        direction: 'column',
        gap: 16,
        style: {
          padding: '20px 24px',
          background: '#f5f7fa',
        },
      },
    });
    expect(root?.children?.[0]).toMatchObject({
      component: 'Typography.Title',
      children: '工作台首页',
      props: { level: 3 },
    });
  });

  it('maps horizontal rows to Row and Col nodes with estimated spans', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '1:1',
        name: 'KPI row',
        type: 'FRAME',
        layoutMode: 'HORIZONTAL',
        itemSpacing: 12,
        absoluteBoundingBox: { x: 0, y: 0, width: 1200, height: 120 },
        children: [
          {
            id: '1:2',
            name: 'Card one',
            type: 'FRAME',
            absoluteBoundingBox: { x: 0, y: 0, width: 300, height: 120 },
            children: [],
          },
          {
            id: '1:3',
            name: 'Card two',
            type: 'FRAME',
            absoluteBoundingBox: { x: 312, y: 0, width: 300, height: 120 },
            children: [],
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root).toMatchObject({
      component: 'Row',
      props: { gutter: [12, 12], align: 'middle' },
    });
    expect(root?.children).toHaveLength(2);
    expect(root?.children?.[0]).toMatchObject({
      component: 'Col',
      props: { span: 6 },
      children: [{ component: 'Card' }],
    });
  });

  it('maps frames to an absolute-positioned pixel layout when requested', () => {
    const result = convertFigmaToPageSchema(
      {
        name: 'Pixel dashboard',
        document: {
          id: '4:1',
          name: 'Dashboard canvas',
          type: 'FRAME',
          absoluteBoundingBox: { x: 100, y: 200, width: 800, height: 600 },
          fills: [{ type: 'SOLID', color: { r: 1, g: 1, b: 1 }, opacity: 1 }],
          children: [
            {
              id: '4:2',
              name: 'Title',
              type: 'TEXT',
              characters: '运营工作台',
              absoluteBoundingBox: { x: 124, y: 232, width: 180, height: 32 },
              fills: [{ type: 'SOLID', color: { r: 0.1, g: 0.12, b: 0.16 }, opacity: 1 }],
              style: { fontSize: 24, fontWeight: 600, lineHeightPx: 32 },
            },
            {
              id: '4:3',
              name: 'Metric card',
              type: 'FRAME',
              absoluteBoundingBox: { x: 124, y: 300, width: 240, height: 96 },
              fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 0.98 }, opacity: 1 }],
              cornerRadius: 8,
            },
          ],
        },
      },
      { mode: 'pixel' },
    );

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root).toMatchObject({
      component: 'Container',
      style: {
        position: 'relative',
        width: 800,
        height: 600,
        overflow: 'hidden',
        background: '#ffffff',
      },
    });
    expect(root?.children?.[0]).toMatchObject({
      component: 'Typography.Text',
      children: '运营工作台',
      style: {
        position: 'absolute',
        left: 24,
        top: 32,
        width: 180,
        height: 32,
        fontSize: 24,
        fontWeight: 600,
        lineHeight: '32px',
        color: '#1a1f29',
        zIndex: 1,
      },
    });
    expect(root?.children?.[1]).toMatchObject({
      component: 'Container',
      style: {
        position: 'absolute',
        left: 24,
        top: 100,
        width: 240,
        height: 96,
        background: '#f5f7fa',
        borderRadius: 8,
        zIndex: 2,
      },
    });
  });

  it('keeps unsupported pixel nodes visible and reports diagnostics', () => {
    const result = convertFigmaToPageSchema(
      {
        document: {
          id: '5:1',
          name: 'Icon canvas',
          type: 'FRAME',
          absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 80 },
          children: [
            {
              id: '5:2',
              name: 'Vector logo',
              type: 'VECTOR',
              absoluteBoundingBox: { x: 20, y: 16, width: 32, height: 32 },
            },
          ],
        },
      },
      { mode: 'pixel' },
    );

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root?.children?.[0]).toMatchObject({
      component: 'Container',
      style: {
        position: 'absolute',
        left: 20,
        top: 16,
        width: 32,
        height: 32,
      },
    });
    expect(JSON.stringify(root?.children?.[0])).toContain('Vector logo');
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        level: 'warning',
        nodeId: '5:2',
        message: expect.stringContaining('Cannot pixel-render Figma node type'),
      }),
    ]);
  });

  it('renders complex pixel nodes as Image when an exported node asset is available', () => {
    const result = convertFigmaToPageSchema(
      {
        document: {
          id: '6:1',
          name: 'Icon canvas',
          type: 'FRAME',
          absoluteBoundingBox: { x: 0, y: 0, width: 120, height: 80 },
          children: [
            {
              id: '6:2',
              name: 'Vector logo',
              type: 'VECTOR',
              absoluteBoundingBox: { x: 20, y: 16, width: 32, height: 32 },
            },
          ],
        },
      },
      {
        mode: 'pixel',
        assets: {
          byNodeId: {
            '6:2': {
              src: '/assets/figma/vector-logo.svg',
              mimeType: 'image/svg+xml',
              width: 32,
              height: 32,
            },
          },
        },
      },
    );

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root?.children?.[0]).toMatchObject({
      component: 'Image',
      props: {
        src: '/assets/figma/vector-logo.svg',
        preview: false,
        width: 32,
        height: 32,
      },
      style: {
        position: 'absolute',
        left: 20,
        top: 16,
        width: 32,
        height: 32,
        objectFit: 'contain',
      },
    });
    expect(result.diagnostics).toEqual([]);
  });

  it('recognizes common admin component names and text content', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '2:1',
        name: 'Filter form',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        children: [
          {
            id: '2:2',
            name: 'Primary Button',
            type: 'INSTANCE',
            children: [{ id: '2:3', name: 'label', type: 'TEXT', characters: '查询' }],
          },
          {
            id: '2:4',
            name: 'Keyword Input',
            type: 'INSTANCE',
            children: [
              { id: '2:5', name: 'placeholder', type: 'TEXT', characters: '请输入关键词' },
            ],
          },
          {
            id: '2:6',
            name: 'Status Select',
            type: 'INSTANCE',
            children: [{ id: '2:7', name: 'placeholder', type: 'TEXT', characters: '请选择状态' }],
          },
        ],
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root?.children).toEqual([
      expect.objectContaining({
        component: 'Button',
        props: { type: 'primary' },
        children: '查询',
      }),
      expect.objectContaining({
        component: 'Input',
        props: { placeholder: '请输入关键词' },
      }),
      expect.objectContaining({
        component: 'Select',
        props: { placeholder: '请选择状态' },
      }),
    ]);
  });

  it('keeps unsupported nodes editable and reports diagnostics', () => {
    const result = convertFigmaToPageSchema({
      document: {
        id: '3:1',
        name: 'Vector logo',
        type: 'VECTOR',
        absoluteBoundingBox: { x: 0, y: 0, width: 64, height: 64 },
      },
    });

    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    expect(root).toMatchObject({
      component: 'Container',
      props: {
        style: {
          width: 64,
          height: 64,
        },
      },
    });
    expect(result.diagnostics).toEqual([
      expect.objectContaining({
        level: 'warning',
        nodeId: '3:1',
        message: expect.stringContaining('Unsupported Figma node type'),
      }),
    ]);
  });

  it('rejects non-Figma JSON instead of importing it as an empty design', () => {
    const pageSchema = {
      id: 'page-1',
      name: '普通页面',
      surface: 'page',
      body: [{ id: 'button-1', component: 'Button', children: '保存' }],
    };
    const gatewayDocument = {
      id: 'api-1',
      name: '接口定义',
      type: 'api-gateway',
      nodes: [],
      edges: [],
    };
    const randomJson = { foo: 'bar', list: [1, 2, 3] };
    const jsonArray = ['not', 'figma'];

    for (const input of [pageSchema, gatewayDocument, randomJson, jsonArray]) {
      expect(() =>
        convertFigmaToPageSchema(input as Parameters<typeof convertFigmaToPageSchema>[0]),
      ).toThrowError(/not look like a Figma/i);
    }
  });

  it('converts the bundled admin fixture into a useful PageSchema', () => {
    const result = convertFigmaToPageSchema(sampleFigmaAdminPage);
    const root = Array.isArray(result.schema.body) ? result.schema.body[0] : result.schema.body;
    const content = root?.children ?? [];

    expect(result.schema).toMatchObject({
      name: 'Figma 后台页示例',
      surface: 'page',
    });
    expect(root).toMatchObject({
      component: 'Container',
      props: {
        direction: 'column',
      },
    });
    expect(content.some((node) => node.component === 'Typography.Title')).toBe(true);
    expect(JSON.stringify(result.schema)).toContain('"component":"Table"');
    expect(JSON.stringify(result.schema)).toContain('"component":"Statistic"');
  });

  it('parses a Figma import zip package with document JSON and exported assets', () => {
    const parsed = parseFigmaImportPackage(decodeBase64Zip(FIGMA_IMPORT_ZIP_BASE64), {
      assetUrlResolver: (asset) => `/uploaded/${asset.path}`,
    });

    expect(parsed.figma).toMatchObject({
      name: 'Asset package',
      document: {
        id: '0:1',
        type: 'FRAME',
      },
    });
    expect(parsed.assets.byNodeId?.['0:2']).toMatchObject({
      src: '/uploaded/assets/0_2.svg',
      path: 'assets/0_2.svg',
      mimeType: 'image/svg+xml',
      width: 24,
      height: 24,
    });
    expect(parsed.files['assets/0_2.svg']).toBeInstanceOf(Uint8Array);
  });
});
