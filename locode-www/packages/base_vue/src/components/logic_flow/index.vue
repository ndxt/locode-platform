<template>
    <div :id="id" class="logic_flow"></div>
    <div class="logic_flow_tool">2</div>
</template>

<script setup>
import './style.less'
import { ref, computed, nextTick, onMounted } from 'vue'
import LogicFlow from '@logicflow/core'
import { InsertNodeInPolyline } from '@logicflow/extension'

const props = defineProps({
    id: { type: String, default: 'logic_flow_id' },
})
const emits = defineEmits(['complete'])
const init = async () => {
    const {id} = props
    const lf = new LogicFlow({
        container: document.getElementById(id),
        plugins: [ InsertNodeInPolyline],
        stopScrollGraph: true,
        // stopZoomGraph: true,
        nodeTextEdit: false,
        edgeTextEdit: false,
        autoExpand: false,
        adjustEdgeStartAndEnd: true,
        background: { backgroundColor: '#EDEFF3' },
        keyboard: { enabled: true },
        style: {
            baseEdge: {
                hover: { stroke: 'red' },
            },
            outline: {
                strokeWidth: 2,
                stroke: '#2D55FF',
                hover: { stroke: '#2D55FF' },
            },
            edgeText: {
                fontSize: 14,
                overflowMode: 'autoWrap',
                background: {
                    fill: '#EDEFF3',
                },
            },
        },
    })
}

onMounted(init)
</script>