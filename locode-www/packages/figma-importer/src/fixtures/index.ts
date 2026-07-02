export const sampleFigmaAdminPage = {
  name: 'Figma 后台页示例',
  document: {
    id: '100:1',
    name: 'Figma 后台页示例',
    type: 'FRAME',
    layoutMode: 'VERTICAL',
    itemSpacing: 24,
    paddingLeft: 24,
    paddingRight: 24,
    paddingTop: 24,
    paddingBottom: 24,
    fills: [{ type: 'SOLID', color: { r: 0.96, g: 0.97, b: 0.98 }, opacity: 1 }],
    absoluteBoundingBox: { x: 0, y: 0, width: 1440, height: 960 },
    children: [
      {
        id: '100:2',
        name: '页面标题',
        type: 'TEXT',
        characters: '运营工作台',
        style: { fontSize: 24, fontWeight: 600 },
      },
      {
        id: '100:3',
        name: '查询表单卡片',
        type: 'FRAME',
        layoutMode: 'VERTICAL',
        itemSpacing: 16,
        children: [
          {
            id: '100:4',
            name: '关键词 Input',
            type: 'INSTANCE',
            children: [
              { id: '100:5', name: 'placeholder', type: 'TEXT', characters: '请输入关键词' },
            ],
          },
          {
            id: '100:6',
            name: '查询 Primary Button',
            type: 'INSTANCE',
            children: [{ id: '100:7', name: 'label', type: 'TEXT', characters: '查询' }],
          },
        ],
      },
      {
        id: '100:8',
        name: '指标卡片行',
        type: 'FRAME',
        layoutMode: 'HORIZONTAL',
        itemSpacing: 16,
        absoluteBoundingBox: { x: 24, y: 180, width: 1392, height: 120 },
        children: [
          {
            id: '100:9',
            name: '销售额 Statistic Card',
            type: 'INSTANCE',
            absoluteBoundingBox: { x: 24, y: 180, width: 336, height: 120 },
            children: [
              { id: '100:10', name: 'title', type: 'TEXT', characters: '销售额' },
              { id: '100:11', name: 'value', type: 'TEXT', characters: '158000' },
            ],
          },
          {
            id: '100:12',
            name: '转化率 Statistic Card',
            type: 'INSTANCE',
            absoluteBoundingBox: { x: 376, y: 180, width: 336, height: 120 },
            children: [
              { id: '100:13', name: 'title', type: 'TEXT', characters: '转化率' },
              { id: '100:14', name: 'value', type: 'TEXT', characters: '24.5' },
            ],
          },
        ],
      },
      {
        id: '100:15',
        name: '数据 Table Card',
        type: 'INSTANCE',
        children: [
          { id: '100:16', name: 'title', type: 'TEXT', characters: '主数据管理' },
          { id: '100:17', name: 'column', type: 'TEXT', characters: '名称' },
          { id: '100:18', name: 'column', type: 'TEXT', characters: '状态' },
          { id: '100:19', name: 'column', type: 'TEXT', characters: '更新时间' },
        ],
      },
    ],
  },
} as const;
