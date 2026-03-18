<template>
    <div class="flow_panel">
        <Form layout="inline" :items="searchItems" :data="params" @finish="reload" style="margin-bottom: 10px">
            <template #operation>
                <SetFlow :moduleOptions="moduleOptions" :defaultModuleId="params.moduleId"
                    :applicationId="appInfo.applicationId" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="developFlowColumn" :query="queryFlow">
            <template #version="row">{{ row.version || row.flowVersion || '-' }}</template>
            <template #operation="row">
                <SetFlow :moduleOptions="moduleOptions" :defaultModuleId="params.moduleId"
                    :applicationId="appInfo.applicationId" @ok="reload" />
                <a-tooltip title="复制" placement="top">
                    <CopyOutlined class="blue" @click="openCopy(row)" />
                </a-tooltip>
                <a-tooltip title="版本" placement="top">
                    <ProfileOutlined class="orange" @click="openVersion(row)" />
                </a-tooltip>
                <a-tooltip :title="isDisabled(row) ? '启用' : '禁用'" placement="top">
                    <component :is="isDisabled(row) ? CheckCircleOutlined : StopOutlined"
                        :class="isDisabled(row) ? 'green' : 'orange'" @click="toggleFlow(row)" />
                </a-tooltip>
                <a-tooltip title="发布" placement="top">
                    <CloudUploadOutlined class="green" @click="publishFlow(row)" />
                </a-tooltip>
                <a-popconfirm :title="`确认删除（${row.flowName || row.flowCode}）？`" placement="topRight"
                    @confirm="removeFlow(row)">
                    <DeleteOutlined class="red" />
                </a-popconfirm>
            </template>
        </Table>

        <CopyFlow ref="CopyRef" @ok="reload" />
        <GetFlowVersion ref="VersionRef" />
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, onMounted } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import {
    EditOutlined,
    CopyOutlined,
    ProfileOutlined,
    CheckCircleOutlined,
    StopOutlined,
    CloudUploadOutlined,
    DeleteOutlined,
} from '@ant-design/icons-vue'
import { flowDefineApi } from '@/api'
import { Form, Table } from '@/components'
import SetFlow from './operation/setFlow.vue'
import CopyFlow from './operation/copyFlow.vue'
import GetFlowVersion from './operation/getFlowVersion.vue'

const route = useRoute()
const TableRef = ref(null)
const CopyRef = ref(null)
const VersionRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const moduleOptions = ref([])
const params = reactive({
    moduleId: '',
    flowName: '',
})
const searchItems = computed(() => [
    {
        key: 'moduleId',
        label: '业务模块',
        type: 'Select',
        validate: true,
        property: { options: moduleOptions.value, allowClear: true, style: { width: '220px' } },
    },
    { key: 'flowName', label: '名称', type: 'Input', property: { allowClear: true, style: { width: '180px' } } },
    { key: 'button', type: 'Button', property: { class: 'blue', htmlType: 'submit' } },
    { key: 'operation' },
])

const queryFlow = async (query = {}) => {
    if (!query.moduleId) {
        return { code: 0, data: { objList: [], pageDesc: { totalRows: 0 } } }
    }
    return flowDefineApi.list(query)
}
const reload = async () => {
    await nextTick()
    await TableRef.value?.reload({ ...params })
}

const loadModules = async () => {
    const { code, data } = await flowDefineApi.list({
        applicationId: appInfo.value.applicationId,
        pageNo: -1,
    })
    if (code !== 0) return
    const list = data?.objList || data || []
    moduleOptions.value = list.map(m => ({
        label: m.moduleName || m.moduleId,
        value: m.moduleId,
    }))
    if (!params.moduleId && moduleOptions.value.length) {
        params.moduleId = moduleOptions.value[0].value
    }
    await reload()
}

const openCopy = row => {
    CopyRef.value?.open(row)
}
const openVersion = row => {
    VersionRef.value?.open(row)
}

const isDisabled = row => row.flowState === 'D'
const publishFlow = async row => {
    const { code } = await flowDefineApi.publish(row)
    if (code === 0) {
        message.success('发布成功')
        await reload()
    }
}
const toggleFlow = async row => {
    const { code } = await (isDisabled(row) ? flowDefineApi.enable(row) : flowDefineApi.disable(row))
    if (code === 0) {
        message.success(isDisabled(row) ? '启用成功' : '禁用成功')
        await reload()
    }
}
const removeFlow = async row => {
    const { code } = await flowDefineApi.delete(row)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

// onMounted(loadModules)
</script>

<style scoped lang="less">
.flow_panel {
    width: 100%;
    display: flex;
    flex-direction: column;
}
</style>
