// LogicFlow 配置
const light = {
    background: { backgroundColor: '#EDEFF3' },
    style: {
        baseEdge: { stroke: '#999' },
        edgeText: { color: '#333', background: { fill: '#EDEFF3' } },
    },
}
const dark = {
    background: { backgroundColor: '#1a1a1a' },
    style: {
        baseEdge: { stroke: '#666' },
        edgeText: { color: '#ddd', background: { fill: '#1a1a1a' } },
    },
}

export const logicFlowConfig = {
    stopScrollGraph: true,
    nodeTextEdit: false,
    edgeTextEdit: false,
    autoExpand: false,
    adjustEdgeStartAndEnd: true,
    background: {
        backgroundColor: '#EDEFF3'
    },
    keyboard: {
        enabled: true
    },
    grid: false,
    style: {
        baseEdge: {
            stroke: '#999',
            strokeWidth: 2,
            hover: {
                stroke: '#2D55FF'
            },
        },
        outline: {
            strokeWidth: 2,
            stroke: '#2D55FF',
            hover: {
                stroke: '#2D55FF'
            },
        },
        edgeText: {
            fontSize: 14,
            overflowMode: 'autoWrap',
            background: {
                fill: '#EDEFF3',
            },
        },
    },
}

export const themeConfig = { light, dark }

// 导出图片时注入到 SVG 中的 CSS（foreignObject 内的 HTML 节点样式）
export const getSnapshotCssRules = (isDark) => {
  const bg = isDark ? '#2a2a2a' : '#fff'
  const color = isDark ? '#ddd' : 'inherit'
  const titleBg = isDark ? '#3a3a3a' : '#ddd'
  const titleTNodeBg = isDark ? '#5a3a20' : '#f7d1b5'
  const noFieldColor = isDark ? '#666' : '#999'
  return `
  foreignObject {
    overflow: initial;
  }
  .html-node {
    width: 100%;
    min-height: 100%;
    background: ${bg};
    color: ${color};
    border-radius: 10px;
    display: flex;
    flex-direction: column;
    overflow: hidden;
  }
  .html-node .title {
    background: ${titleBg};
    text-align: center;
    padding: 3px 5px;
    position: relative;
    font-size: 12px;
  }
  .html-node .title.T-node {
    background: ${titleTNodeBg};
  }
  .html-node .title .table_name {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    width: 100%;
  }
  .html-node .title .table_name:first-of-type {
    font-weight: bold;
  }
  .html-node .title .table_tag {
    position: absolute;
    top: 5px;
    left: 5px;
    text-align: left;
  }
  .html-node .title .table_tag img {
    width: 30px;
    height: 30px;
    border-radius: 10px;
    border: 1px solid transparent;
  }
  .html-node .title .table_tag .tag_items {
    display: none;
  }
  .html-node .fields {
    overflow: hidden;
    flex: auto;
    font-size: 12px;
    display: flex;
    flex-direction: column;
    padding: 5px;
  }
  .html-node .fields.no {
    justify-content: center;
    align-items: center;
    color: ${noFieldColor};
  }
  .html-node .fields .field {
    display: flex;
  }
  .html-node .fields .field.pk {
    color: #1677ff;
  }
  .html-node .fields .field:not(:first-of-type) {
    margin-top: 5px;
  }
  .html-node .fields .field span {
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .html-node .fields .field span:nth-of-type(1) {
    width: 37.5%;
    padding-right: 5px;
  }
  .html-node .fields .field span:nth-of-type(2) {
    width: 37.5%;
  }
  .html-node .fields .field span:nth-of-type(3) {
    width: 25%;
    text-align: center;
  }
`
}
