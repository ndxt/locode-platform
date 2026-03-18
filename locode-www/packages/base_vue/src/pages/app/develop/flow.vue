<template>
    <div class="flow_panel">
        <div class="left">
            <Form layout="inline" :items="developItems.reloadFlowItem" :data="params" @finish="reload"
                style="margin-bottom: 10px">
                <template #operation>
                    <SetFlow @ok="reload" />
                </template>
            </Form>
            <Table ref="TableRef" column="developFlowColumn" :query="flowDefineApi.list">
                <template #flowState="row">
                    <a-tag :bordered="false" :color="flowState[row.flowState]?.color">
                        {{ flowState[row.flowState]?.text }}
                    </a-tag>
                </template>
                <template #operation="row">
                    <SetFlow :row="row" @ok="reload" />
                    <a-tooltip title="复制" placement="top">
                        <CopyOutlined class="blue" @click="openCopy(row)" />
                    </a-tooltip>
                    <a-tooltip title="版本" placement="top">
                        <ProfileOutlined class="orange" @click="openVersion(row)" />
                    </a-tooltip>
                    <a-tooltip :title="row.flowState === 'D' ? '启用' : '禁用'">
                        <CheckCircleOutlined v-if="row.flowState === 'D'" class="green" @click="enableFlow(row)" />
                        <StopOutlined v-else class="red" @click="disableFlow(row)" />
                    </a-tooltip>
                    <a-popconfirm :title="`发布（${row.flowName}）？`" @confirm="publishFlow(row)">
                        <a-tooltip title="发布" placement="right">
                            <SendOutlined class="orange" />
                        </a-tooltip>
                    </a-popconfirm>
                    <a-popconfirm :title="`删除（${row.flowName}）？`" @confirm="removeFlow(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>

            <CopyFlow ref="CopyRef" @ok="reload" />
            <GetFlowVersion ref="VersionRef" />
        </div>
        <div class="right">
            2
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { flowDefineApi } from '@/api'
import { Form, Table } from '@/components'
import { developItems } from '../form_items'
import SetFlow from './operation/setFlow.vue'
import CopyFlow from './operation/copyFlow.vue'
import GetFlowVersion from './operation/getFlowVersion.vue'

const route = useRoute()
const TableRef = ref(null)
const CopyRef = ref(null)
const VersionRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const flowState = {
    A: { text: '草稿', color: '' },
    B: { text: '正常', color: 'blue' },
    C: { text: '过期', color: 'orange' },
    D: { text: '禁用', color: 'red' },
    E: { text: '已发布', color: 'green' },
}
const params = reactive({})
const reload = async () => {
    await nextTick()
    const { moduleId } = route.query
    if (!moduleId) return
    await TableRef.value?.reload({
        ...params,
        moduleId,
        // '(like)versionLabel_lk': versionLabel,
    })
}
const openCopy = row => {
    CopyRef.value?.open(row)
}
const openVersion = row => {
    VersionRef.value?.open(row)
}

const enableFlow = async ({ flowCode }) => {
    const { code } = await flowDefineApi.enable(flowCode)
    if (code === 0) {
        message.success('启用成功')
        await reload()
    }
}
const disableFlow = async ({ flowCode }) => {
    const { code } = await flowDefineApi.disable(flowCode)
    if (code === 0) {
        message.success('禁用成功')
        await reload()
    }
}
const publishFlow = async row => {
    const { code } = await flowDefineApi.publish(row)
    if (code === 0) {
        message.success('发布成功')
        await reload()
    }
}
const removeFlow = async ({ flowCode }) => {
    const { code } = await flowDefineApi.delete(flowCode)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
watch(() => route.query.moduleId, (newVal) => {
    params.moduleId = newVal || ''
    reload()
})
</script>

<style scoped lang="less">
.flow_panel {
    display: flex;

    .left {
        flex: 2;
        display: flex;
        flex-direction: column;
    }

    .right {
        flex: 1;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>
