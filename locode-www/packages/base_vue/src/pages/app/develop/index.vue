<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active">
            <a-tab-pane v-for="v in tabs" :key="v.key" :tab="v.title" />
        </a-tabs>
        <component :is="Widget" />
        <!-- <Form layout="inline" :items="renderMode[active].formItem" :data="renderMode[active].params"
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
</Table> -->
    </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import Flow from './flow.vue'

const Widget = computed(() => tabs.find(f => f.key === active.value)?.widget)
const active = ref('flow')
// const selected = ref([])
// const taskType = { 1: 'GET请求', 3: 'POST方法触发', 5: 'PUT请求', 6: 'DELETE请求', 2: '定时任务', 4: '消息触发任务', 7: '子模块' }
// const logLevel = {
//     1: { text: 'ERROR', color: 'blue' },
//     3: { text: 'INFO', color: 'orange' },
//     7: { text: 'DEBUG', color: 'red' },
// }
const tabs = [
    // { key: 'page', title: '页面', widget: Page },
    // { key: 'dde', title: '接口', widget: Dde },
    { key: 'flow', title: '流程', widget: Flow },
    // { key: 'data', title: '数据', widget: Data },
    // { key: 'doc', title: '文档', widget: Doc },
]
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
