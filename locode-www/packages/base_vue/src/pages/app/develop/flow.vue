<template>
    <div class="flow_panel">
        <div class="left">
            <Form layout="inline" :items="developFlowItems.reloadFlowItem({ reload })" :data="params" @finish="reload"
                style="margin-bottom: 10px">
                <template #operation>
                    <SetFlow @ok="reload" />
                </template>
            </Form>
            <Table ref="TableRef" column="developFlowColumn" :query="flowDefineApi.list">
                <template #flowName="row">
                    <a-tooltip title="查看" placement="left">
                        <div class="to" @click="to(row)">{{ row.flowName }}</div>
                    </a-tooltip>
                </template>
                <template #flowState="row">
                    <a-tag :bordered="false" :color="flowState(row.flowState)?.color">
                        {{ flowState(row.flowState)?.dataValue }}
                    </a-tag>
                </template>
                <template #operation="row">
                    <template v-if="['A', 'B'].includes(row.flowState)">
                        <SetFlow :row="row" @ok="reload" />
                        <CopyFlow :row="row" @ok="reload" />
                        <GetFlowInstance :row="row" />
                        <GetFlowVersion :row="row" />
                        <a-popconfirm :title="`发布（${row.flowName}）？`" placement="left" @confirm="publishFlow(row)">
                            <a-tooltip title="发布">
                                <SendOutlined class="orange" />
                            </a-tooltip>
                        </a-popconfirm>
                    </template>
                    <a-tooltip :title="row.flowState === 'D' ? '启用' : '禁用'">
                        <CheckCircleOutlined v-if="row.flowState === 'D'" class="green" @click="enableFlow(row)" />
                        <StopOutlined v-else class="red" @click="disableFlow(row)" />
                    </a-tooltip>
                    <a-popconfirm :title="`删除（${row.flowName}）？`" @confirm="removeFlow(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
        </div>
        <div class="right">
            <a-collapse ghost v-model:activeKey="activeKeys">
                <a-collapse-panel key="variable" header="流程变量">
                    <div style="margin-bottom: 10px;">
                        <SetFlowParams type="variable" @ok="reloadParams('variable')" />
                        <a-button size="small" @click="reloadParams('variable')">刷新</a-button>
                    </div>
                    <Table ref="VariableTableRef" column="developFlowVariableColumn"
                        :query="flowModuleApi.listVariables" :useOrder="false">
                        <template #varType="row">{{ varType[row.varType] }}</template>
                        <template #operation="row">
                            <SetFlowParams type="variable" :row="row" @ok="reloadParams('variable')" />
                            <a-popconfirm :title="`删除（${row.varName}）？`" placement="topRight"
                                @confirm="removeParams('variable', row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </Table>
                </a-collapse-panel>
                <a-collapse-panel key="stage" header="流程阶段">
                    <div style="margin-bottom: 10px;">
                        <SetFlowParams type="stage" @ok="reloadParams('stage')" />
                        <a-button size="small" @click="reloadParams('stage')">刷新</a-button>
                    </div>
                    <Table ref="StageTableRef" column="developFlowStageColumn" :query="flowModuleApi.listStages"
                        :useOrder="false">
                        <template #operation="row">
                            <SetFlowParams type="stage" :row="row" @ok="reloadParams('stage')" />
                            <a-popconfirm :title="`删除（${row.stageName}）？`" placement="topRight"
                                @confirm="removeParams('stage', row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </Table>
                </a-collapse-panel>
                <a-collapse-panel key="role" header="办件角色">
                    <div style="margin-bottom: 10px;">
                        <SetFlowParams type="role" @ok="reloadParams('role')" />
                        <a-button size="small" @click="reloadParams('role')">刷新</a-button>
                    </div>
                    <Table ref="RoleTableRef" column="developFlowRoleColumn" :query="flowModuleApi.listRoles"
                        :useOrder="false">
                        <template #operation="row">
                            <SetFlowParams type="role" :row="row" @ok="reloadParams('role')" />
                            <a-popconfirm :title="`删除（${row.roleName}）？`" placement="topRight"
                                @confirm="removeParams('role', row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </Table>
                </a-collapse-panel>
                <a-collapse-panel key="organize" header="组织角色">
                    <div style="margin-bottom: 10px;">
                        <SetFlowParams type="organize" @ok="reloadParams('organize')" />
                        <a-button size="small" @click="reloadParams('organize')">刷新</a-button>
                    </div>
                    <Table ref="OrganizeTableRef" column="developFlowOrganizeColumn"
                        :query="flowModuleApi.listOrganizes" :useOrder="false">
                        <template #operation="row">
                            <SetFlowParams type="organize" :row="row" @ok="reloadParams('organize')" />
                            <a-popconfirm :title="`删除（${row.orgName}）？`" placement="topRight"
                                @confirm="removeParams('organize', row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </Table>
                </a-collapse-panel>
            </a-collapse>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { flowDefineApi, flowModuleApi } from '@/api'
import { Form, Table } from '@/components'
import { developFlowItems } from '../form_items'
import SetFlow from './operation/setFlow.vue'
import CopyFlow from './operation/copyFlow.vue'
import GetFlowInstance from './operation/getFlowInstance.vue'
import GetFlowVersion from './operation/getFlowVersion.vue'
import SetFlowParams from './operation/setFlowParams.vue'

const route = useRoute()
const store = useStore()
const TableRef = ref(null)
const VariableTableRef = ref(null)
const StageTableRef = ref(null)
const RoleTableRef = ref(null)
const OrganizeTableRef = ref(null)
const moduleId = computed(() => route.query.moduleId || '')
const flowState = computed(() => value => store.getters.getDict('FLOW_STATE').find(f => f.dataCode === value))
const varType = {
    E: '集合',
    S: '单值',
}
const activeKeys = ref(['variable', 'stage', 'role', 'organize'])
const params = reactive({})
const reload = async () => {
    await nextTick()
    if (!moduleId.value) return
    await TableRef.value?.reload({
        moduleId: moduleId.value,
        ...params,
        // '(like)flowName_lk': params.flowName,
    })
}
const to = () => {
    window.open(`https://cloud.centit.com/locode/shenbi/?mode=shell`)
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
const publishFlow = async ({ flowCode }) => {
    const { code } = await flowDefineApi.publish(flowCode)
    if (code === 0) {
        message.success('发布成功')
        await reload()
    }
}
const removeFlow = async ({ flowCode }) => {
    const { code } = await flowDefineApi.recycle(flowCode)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}
const reloadParams = async type => {
    await nextTick()
    if (!moduleId.value) return
    const query = { moduleId: moduleId.value }
    switch (type) {
        case 'variable':
            await VariableTableRef.value.reload(query)
            break
        case 'stage':
            await StageTableRef.value.reload(query)
            break
        case 'role':
            await RoleTableRef.value.reload(query)
            break
        case 'organize':
            await OrganizeTableRef.value.reload(query)
            break
    }
}
const removeParams = async (type, row) => {
    if (!moduleId.value) return
    let res = { code: 0 }
    switch (type) {
        case 'variable':
            res = await flowModuleApi.deleteVariable(moduleId.value, row.varName)
            break
        case 'stage':
            res = await flowModuleApi.deleteStage(moduleId.value, row.stageCode)
            break
        case 'role':
            res = await flowModuleApi.deleteRole(moduleId.value, row.roleCode)
            break
        case 'organize':
            res = await flowModuleApi.deleteOrganize(moduleId.value, row.roleCode)
            break
    }
    if (res.code === 0) {
        message.success('删除成功')
        await reloadParams(type)
    }
}

watch(() => moduleId.value, async () => {
    reload()
    await Promise.allSettled([
        reloadParams('variable'),
        reloadParams('stage'),
        reloadParams('role'),
        reloadParams('organize'),
    ])
    activeKeys.value = ['variable']
}, { immediate: true })
</script>

<style scoped lang="less">
.flow_panel {
    display: flex;
    overflow: hidden;

    .left {
        flex: 2;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .right {
        flex: 1;
        display: flex;
        flex-direction: column;
        overflow: hidden auto;
    }
}
</style>
