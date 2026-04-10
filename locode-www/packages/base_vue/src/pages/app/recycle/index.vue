<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active" @change="change">
            <a-tab-pane v-for="(v, k) in renderMode" :key="k" :tab="v.title" />
        </a-tabs>
        <Form layout="inline" :items="currentMode.formItem" :data="currentMode.params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <a-popconfirm :title="`确定${selected.length ? '删除选中项' : '清空回收站'}吗？`" @confirm="clear">
                    <a-button class="red">{{ selected.length ? '批量删除' : '清空回收站' }}</a-button>
                </a-popconfirm>
            </template>
        </Form>
        <Table ref="TableRef" :column="currentMode.column" :query="currentMode.query" :selection="{ type: 'checkbox' }"
            @select="rows => selected = rows">
            <template #pageState="row">
                <a-tag v-if="row.publishTime" :bordered="false" color="blue">已发布</a-tag>
            </template>
            <template #ddeState="row">
                <a-tag v-if="row.publishTime" :bordered="false" color="blue">已发布</a-tag>
            </template>
            <template #taskType="row">{{ taskType(row.taskType) }}</template>
            <template #logLevel="row">
                <a-tag :bordered="false" :color="logLevel(row.logLevel)?.color">
                    {{ logLevel(row.logLevel)?.dataValue }}
                </a-tag>
            </template>
            <template #flowState="row">
                <a-tag :bordered="false" :color="flowState(row.flowState)?.color">
                    {{ flowState(row.flowState)?.dataValue }}
                </a-tag>
            </template>
            <template #operation="row">
                <a-tooltip title="还原" placement="left">
                    <UndoOutlined class="orange" @click="recover(row)" />
                </a-tooltip>
                <a-popconfirm :title="`删除（${row?.pageName || row?.optName || row?.flowName}）？`" @confirm="del(row)"
                    placement="topRight">
                    <DeleteOutlined class="red" />
                </a-popconfirm>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { getCache, setCache } from '@/utils'
import { pageApi, ddeApi, flowDefineApi } from '@/api'
import { Form, Table } from '@/components'
import { recycleItems } from '../form_items'

const TableRef = ref(null)
const route = useRoute()
const store = useStore()
const active = ref('page')
const selected = ref([])
const taskType = computed(() => value => store.getters.getDict('DDE_TYPE').find(f => f.dataCode === value)?.dataValue)
const logLevel = computed(() => value => store.getters.getDict('DDE_LOG_LEVEL').find(f => f.dataCode === value))
const flowState = computed(() => value => store.getters.getDict('FLOW_STATE').find(f => f.dataCode === value))
const currentMode = computed(() => renderMode[active.value])
const renderMode = reactive({
    page: {
        title: '页面',
        formItem: recycleItems.reloadPageItem,
        params: {},
        column: 'recyclePageColumn',
        query: pageApi.garbage,
        recover: ({ pageId }) => pageApi.recover(pageId),
        delete: ({ pageId }) => pageApi.delete({ pageId }),
        clear: (p, pageIds) => pageApi.clear({
            ...p,
            ...(pageIds ? { pageIds } : null),
        }),
    },
    dde: {
        title: '接口',
        formItem: recycleItems.reloadDdeItem,
        params: {},
        column: 'recycleDdeColumn',
        query: ddeApi.garbage,
        recover: ({ optApiId }) => ddeApi.recover(optApiId),
        delete: ({ optApiId }) => ddeApi.delete(optApiId),
        clear: (p, optApiIds) => ddeApi.clear({
            ...p,
            ...(optApiIds ? { optApiIds } : null),
        }),
    },
    flow: {
        title: '流程',
        formItem: recycleItems.reloadFlowItem,
        params: {},
        column: 'recycleFlowColumn',
        query: flowDefineApi.garbage,
        recover: ({ flowCode }) => flowDefineApi.recover(flowCode),
        delete: ({ flowCode }) => flowDefineApi.delete(flowCode),
        clear: (p, flowCodes) => flowDefineApi.clear({
            ...p,
            ...(flowCodes ? { flowCodes } : null),
        }),
    },
})
const change = async () => {
    await reload()
    setCache('appState', {
        modeTab: active.value,
    })
}
const reload = async () => {
    await nextTick()
    const { params } = currentMode.value
    await TableRef.value.reload({
        applicationId: route.params.applicationId,
        ...params,
    })
}
const recover = async row => {
    const { code } = await currentMode.value.recover(row)
    if (code === 0) {
        message.success('还原成功')
        await reload()
    }
}
const del = async row => {
    const { code } = await currentMode.value.delete(row)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}
const clear = async () => {
    const { code } = await currentMode.value.clear({
        applicationId: route.params.applicationId,
    }, selected.value.length ? selected.value.map(m => m.pageId || m.optApiId || m.flowCode) : null)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(async () => {
    const { modeTab = 'page' } = getCache('appState') || {}
    active.value = modeTab
    await reload()
})
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
