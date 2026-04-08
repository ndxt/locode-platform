import { HtmlNode, HtmlNodeModel } from '@logicflow/core';
import store from '@/store';

class NodeModel extends HtmlNodeModel {
  initNodeData(data) {
    super.initNodeData(data);
    this.width = 300;
    this.height = 170;
  }

  getNodeStyle() {
    const style = super.getNodeStyle();
    return style;
  }

  setAttributes() {
    super.setAttributes();
    this.sourceRules = [
      {
        message: '禁止自身回连',
        validate: (source, target) => source.id !== target.id,
      },
      {
        message: '目标节点相同',
        validate: (source, target) => {
          const edge = this.graphModel.getNodeOutgoingEdge(source.id);
          return !edge.some((s) => s.targetNodeId === target.id);
        },
      },
    ];
  }
}

class NodeView extends HtmlNode {
  setHtml(rootEl) {
    const { tableName, tableLabelName, tableTag, metadataJson, publishStatus } =
      this.props.model.properties || {};
    const el = document.createElement('div');
    el.className = 'html-node';
    el.dataset.nodeId = this.props.model.id;
    const getImgUrl = (name) => {
      if (!name) return;
      return new URL(`../../image/flag/${name}.png`, import.meta.url).href;
    };
    let items = '';
    const imgs = { circle: 7, flag: 7, star: 7 };
    for (const key in imgs) {
      for (let i = 1; i <= imgs[key]; i++) {
        items += `<img id="${`${key}_${i}`}" src="${getImgUrl(`${key}_${i}`)}"/>`;
      }
    }
    const head = document.createElement('div');
    head.className = `title ${this.props.model.type || ''} ${publishStatus === 'S' ? 'published' : ''}`;
    head.innerHTML = `
        <div class="table_name">${tableName || ''}</div>
        <div class="table_name">（${tableLabelName || ''}）</div>
        <div class="table_tag">
          <img src="${getImgUrl(`${tableTag || 'circle_7'}`)}" />
          <div id="${this.props.model.id}_tag" class="tag_items">${items}</div>
        </div>
    `;
    el.appendChild(head);
    const FIELD_TYPE = {
      identity: '自增主键',
      object: 'JSON对象',
      string: '字符串',
      boolean: '布尔型',
      bytes: '大字段',
      text: '大文本',
      integer: '整型',
      long: '长整型',
      timestamp: '时间戳',
      date: '日期型',
      datetime: '日期时间型',
      float: '浮点型',
      double: '双精度浮点型',
      file: '文件',
      fileId: '文件ID',
      money: '金额',
    }
    const { columns } = metadataJson || {};
    const fields = document.createElement('div');
    if (columns && columns.length) {
      fields.className = 'fields';
      columns.forEach((v) => {
        const { columnName, fieldLabelName, fieldType, primaryKey } = v;
        if (!columnName) return;
        const field = document.createElement('div');
        field.className = `field${primaryKey ? ' pk' : ''}`;
        field.innerHTML = `
            <span>${columnName || ''}</span>
            <span>${fieldLabelName || ''}</span>
            <span>${FIELD_TYPE[fieldType] || ''}</span>
          `;
        fields.appendChild(field);
      });
    } else {
      fields.className = 'fields no';
      fields.innerHTML = '暂无字段';
    }
    el.appendChild(fields);
    rootEl.innerHTML = '';
    rootEl.appendChild(el);
    // 根据实际内容高度自适应节点大小
    const contentHeight = el.scrollHeight;
    if (contentHeight > this.props.model.height) {
      this.props.model.height = contentHeight;
    }
    el.addEventListener('dblclick', () => {
      this.props.graphModel.eventCenter.emit('node:dblclick', { data: this.props.model.getData() });
    });
    document.getElementById(`${this.props.model.id}_tag`).addEventListener('click', (e) => {
      e.stopPropagation();
      if (e.target.id === `${this.props.model.id}_tag`) return;
      this.props.model.properties.tableTag = e.target.id;
    });
  }
}

export { NodeModel, NodeView };
