<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active" @change="reload">
            <a-tab-pane key="page" tab="页面" />
            <a-tab-pane key="dde" tab="接口" />
            <a-tab-pane key="flow" tab="流程" />
        </a-tabs>
        <Form layout="inline" :items="recycleReloadItems" :data="params" @finish="reload" style="margin-bottom: 10px">
            <template #operation>
                <a-button class="red" :disabled="!selected.length" @click="batch">批量删除</a-button>
                <a-button class="red" @click="clear" style="margin-left: 10px;">清空回收站</a-button>
            </template>
        </Form>
        <Table ref="TableRef" :column="tableType[active].column" :query="tableType[active].query"
            :selection="{ type: 'checkbox' }" @select="rows => selected = rows">
            <template #taskType="row">{{ taskType[row.taskType] }}</template>
            <template #operation="row">
                <!-- <TransferReductionOperation :type="active" :row="row" @ok="reload" /> -->
                <a-popconfirm :title="`删除（${row?.modelName || row?.packetName || row?.flowName}）？`"
                    @confirm="remove(row)" placement="topRight">
                    <DeleteOutlined class="red" />
                </a-popconfirm>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { h, ref, reactive, computed, nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message, Modal } from 'ant-design-vue'
import { pageApi, ddeApi, flowApi } from '@/api'
import { Form, Table } from '@/components'
import { recycleReloadItems } from '../form_items'
// import TransferReductionOperation from './TransferReductionOperation.vue'

const TableRef = ref(null)
const route = useRoute()
const active = ref('page')
const params = reactive({})
const selected = ref([])
const tableType = computed(() => ({
    page: { column: 'recyclePageColumn', query: pageApi.list, params: { modelName: params.name, isValid: 'T' } },
    dde: { column: 'recycleDdeColumn', query: ddeApi.list, params: { packetName: params.name, isDisable: 'T' } },
    flow: { column: 'recycleFlowColumn', query: flowApi.list, params: { flowName: params.name, flowState: 'D' } },
}))
const taskType = { 1: 'GET请求', 3: 'POST方法触发', 5: 'PUT请求', 6: 'DELETE请求', 2: '定时任务', 4: '消息触发任务' }
const reload = async () => {
    await nextTick()
    await TableRef.value.reload({
        osId: 'BuTdfWzcSuWtab6dPNZaUQ', // route.params.applicationId
        ...tableType.value[active.value].params,
    }, null, {
        sort: 'lastModifyDate',
        order: 'desc',
    })
}
const remove = async ({ modelId, packetId, flowCode }) => {
    let res = { code: 0 }
    switch (active.value) {
        case 'page':
            res = await pageApi.remove(modelId)
            break
        case 'dde':
            res = await ddeApi.remove(packetId)
            break
        case 'flow':
            res = await flowApi.remove(flowCode)
            break
    }
    if (res.code === 0) {
        message.success('删除成功')
        await reload()
    }
}
const batch = async () => {
    if (!selected.value.length) return
    Modal.confirm({
        title: () => '确定删除以下数据吗？',
        content: () => h('div', selected.value.map(m => h('div', m.modelName || m.packetName || m.flowName))),
        async onOk() {
            const ids = {}
            switch (active.value) {
                case 'page':
                    ids.modelIds = selected.value.map(m => m.modelId)
                    break
                case 'dde':
                    ids.packetIds = selected.value.map(m => m.packetId)
                    break
                case 'flow':
                    ids.flowCodes = selected.value.map(m => m.flowCode)
                    break
            }
            del(ids)
        },
        onCancel() { },
    })
}
const clear = async () => {
    Modal.confirm({
        title: () => '确定清空回收站吗？',
        async onOk() {
            del()
        },
        onCancel() { },
    })
}
const del = async ids => {
    const params = {
        applicationId: route.params.applicationId,
        ...ids,
    }
    let res = { code: 0 }
    switch (active.value) {
        case 'page':
            res = await pageApi.batchRemove(params)
            break
        case 'dde':
            res = await ddeApi.batchRemove(params)
            break
        case 'flow':
            res = await flowApi.batchRemove(params)
            break
    }
    if (res.code === 0) {
        message.success('删除成功')
        await reload()
    }
}

// watch(() => route.params.menuId, async () => await reload())
onMounted(reload)
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
