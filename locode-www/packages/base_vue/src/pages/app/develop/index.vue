<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active" @change="changeTab">
            <a-tab-pane v-for="(v, k) in renderMode" :key="k" :tab="v.title" />
        </a-tabs>
        <template v-if="active !== 'doc'">
            <Form layout="inline" :items="renderMode[active].formItem" :data="renderMode[active].params"
                @finish="reload" style="margin-bottom: 10px">
                <template #operation>
                </template>
            </Form>
            <Table ref="TableRef" :column="renderMode[active].column" :query="renderMode[active].query"
                :selection="{ type: 'checkbox' }" @select="rows => selected = rows">
                <span class="enter green">入口页面</span>
                <template #taskType="row">{{ taskType[row.taskType] }}</template>
                <template #logLevel="row">
                    <a-tag :bordered="false" :color="logLevel[row.logLevel]?.color">
                        {{ logLevel[row.logLevel]?.text }}
                    </a-tag>
                </template>
                <template #deleted="row">
                    <CheckOutlined v-if="row.deleted === 'F'" class="mark_check" />
                </template>
                <template #operation="row">
                    <a-popconfirm :title="`删除（${row?.pageName || row?.optName || row?.flowName}）？`"
                        @confirm="remove(row)" placement="topRight">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
        </template>
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { pageApi, ddeApi, flowApi } from '@/api'
import { Form, Table } from '@/components'
import { developItems } from '../form_items'

const TableRef = ref(null)
const route = useRoute()
const active = ref('page')
const selected = ref([])
const taskType = { 1: 'GET请求', 3: 'POST方法触发', 5: 'PUT请求', 6: 'DELETE请求', 2: '定时任务', 4: '消息触发任务', 7: '子模块' }
const logLevel = {
    1: { text: 'ERROR', color: 'blue' },
    3: { text: 'INFO', color: 'orange' },
    7: { text: 'DEBUG', color: 'red' },
}
const renderMode = reactive({
    page: {
        title: '页面',
        formItem: developItems.reloadPageItem,
        params: { isValid: 'T' },
        sort: { sort: 'lastModifyDate', order: 'desc' },
        column: 'developPageColumn',
        query: pageApi.list,
        remove: ({ pageId }) => pageApi.recycle(pageId),
    },
    dde: {
        title: '接口',
        formItem: developItems.reloadDdeItem,
        params: { isDisable: 'T' },
        sort: { sort: 'recordDate', order: 'desc' },
        column: 'developDdeColumn',
        query: ddeApi.list,
        remove: ({ optApiId }) => ddeApi.recycle(optApiId),
    },
    flow: {
        title: '流程',
        formItem: developItems.reloadFlowItem,
        params: { flowState: 'D' },
        column: 'developFlowColumn',
        query: flowApi.list,
        remove: ({ flowCode }) => flowApi.recycle(flowCode),
    },
    data: {
        title: '数据',
        formItem: developItems.reloadPageItem,
        params: { isValid: 'T' },
        sort: { sort: 'lastModifyDate', order: 'desc' },
        column: 'developPageColumn',
        query: pageApi.list,
        remove: ({ pageId }) => pageApi.recycle(pageId),
    },
    doc: {
        title: '文档',
    },
})
const changeTab = () => {
    if (active.value !== 'doc') {
        reload()
    }
}
const reload = async () => {
    await nextTick()
    const { params, sort } = renderMode[active.value]
    await TableRef.value.reload({
        applicationId: route.params.applicationId,
        ...params,
    }, null, sort)
}
const remove = async row => {
    const { code } = await renderMode[active.value].remove(row)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;

    .enter {
        transform: rotate(30deg);
        width: 60px;
        text-align: center;
        position: absolute;
        top: 12px;
        right: -5px;
        font-weight: bold;
        font-size: 11px;
    }
}
</style>
