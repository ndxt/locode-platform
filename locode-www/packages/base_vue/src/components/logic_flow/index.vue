<template>
    <div :id="id" class="logic_flow"></div>
</template>

<script setup>
import './style.less'
import { computed, watch, onMounted, onBeforeUnmount } from 'vue'
import { useStore } from 'vuex'
import LogicFlow from '@logicflow/core'
import { InsertNodeInPolyline, Snapshot, SelectionSelect } from '@logicflow/extension'
import { NodeModel, NodeView } from './node.js'
import { EdgeModel, EdgeView } from './edge.js'
import { logicFlowConfig, themeConfig } from './config.js'
import '@logicflow/core/dist/index.css'
import '@logicflow/extension/lib/index.css'

const store = useStore()
const useDark = computed(() => store.getters.useDark)

const props = defineProps({
    id: { type: String, default: 'logic_flow_id' },
    data: { type: Object, default: null }
})
const emits = defineEmits(['change'])

let lf = null

const applyTheme = (isDark) => {
    if (!lf) return
    const t = isDark ? themeConfig.dark : themeConfig.light
    const container = document.getElementById(props.id)
    const bg = container?.querySelector('.lf-background-area')
    if (bg) bg.style.background = t.background.backgroundColor
    lf.setTheme({
        baseEdge: { ...logicFlowConfig.style.baseEdge, ...t.style.baseEdge },
        edgeText: { ...logicFlowConfig.style.edgeText, ...t.style.edgeText },
    })
}

const init = async () => {
    lf = new LogicFlow({
        container: document.getElementById(props.id),
        plugins: [InsertNodeInPolyline, Snapshot, SelectionSelect],
        ...logicFlowConfig
    })

    lf.register({ type: 'T-node', view: NodeView, model: NodeModel })
    lf.register({ type: 'edge', view: EdgeView, model: EdgeModel })
    lf.setDefaultEdgeType('edge')
    lf.setZoomMaxSize(1.5)
    lf.render(props.data)
    if (props.data) lf.fitView(100)

    applyTheme(useDark.value)
}

watch(useDark, applyTheme)

const getGraphData = () => lf.getGraphData()
const setGraphData = (data) => lf.render(data)
const getInstance = () => lf

onMounted(init)

onBeforeUnmount(() => {
    if (lf) lf.destroy()
})

defineExpose({ getGraphData, setGraphData, getInstance })
</script>
