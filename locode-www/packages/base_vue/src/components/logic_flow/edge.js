import { PolylineEdge, PolylineEdgeModel } from '@logicflow/core'

class EdgeModel extends PolylineEdgeModel {
  initEdgeData(data) {
    super.initEdgeData(data)
    this.offset = 30
  }

  getEdgeStyle() {
    const style = super.getEdgeStyle()
    const { relationType } = this.properties || {}
    switch (relationType) {
      case '1:1':
        style.stroke = '#52c41a'
        break
      case '1:N':
        style.stroke = '#1677ff'
        break
      case 'N:N':
        style.stroke = '#faad14'
        break
    }
    return style
  }

  setAttributes() {
    super.setAttributes()
    if (!this.properties.relationType) {
      this.properties.relationType = '1:N'
    }
  }

  getTextStyle() {
    const style = super.getTextStyle()
    style.fontSize = 14
    style.background = { fill: '#EDEFF3' }
    return style
  }
}

class EdgeView extends PolylineEdge {}

export { EdgeModel, EdgeView }
