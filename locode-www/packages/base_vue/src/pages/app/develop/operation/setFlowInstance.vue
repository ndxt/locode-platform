<template>
    <Modal title="创建流程实例" :width="800" :after="after" :submit="submit" :close="close">
        <template #icon>
            <a-button class="green">新建</a-button>
        </template>
        <Form ref="FormRef" class="inline_form" :items="developFlowItems.setFlowInstanceItem" :data="formData"
            :disabled="loading" :labelCol="{ span: 6 }" />
        <template v-if="listParams.listVariables.length">
            <div>设置流程变量</div>
            <div class="params">
                <a-form-item v-for="(v, i) in listParams.listVariables" :key="i" :label="v.varDesc"
                    :labelCol="{ span: 8 }">
                    <a-input v-model:value="formData.variables[v.varName]" size="small" :placeholder="v.varName" />
                </a-form-item>
            </div>
        </template>
        <template v-if="listParams.listStages.length">
            <div>设置流程阶段</div>
            <div class="params">
                <a-form-item v-for="(v, i) in listParams.listStages" :key="i" :label="v.stageName"
                    :labelCol="{ span: 8 }">
                    <a-input v-model:value="formData.stages[v.stageCode]" size="small" :placeholder="v.stageCode" />
                </a-form-item>
            </div>
        </template>
        <template v-if="listParams.listRoles.length">
            <div>设置办件角色</div>
            <div class="params">
                <a-form-item v-for="(v, i) in listParams.listRoles" :key="i" :label="v.roleName"
                    :labelCol="{ span: 8 }">
                    <a-select v-model:value="formData.roles[v.roleCode]" allowClear showSearch size="small"
                        :options="userOptions" optionFilterProp="label" :dropdownMatchSelectWidth="false"
                        :fieldNames="{ value: 'userCode' }" />
                </a-form-item>
            </div>
        </template>
        <template v-if="listParams.listOrganizes.length">
            <div>设置组织角色</div>
            <div class="params">
                <a-form-item v-for="(v, i) in listParams.listOrganizes" :key="i" :label="v.roleName"
                    :labelCol="{ span: 8 }">
                    <a-select v-model:value="formData.organizes[v.roleCode]" allowClear showSearch size="small"
                        :options="userOptions" optionFilterProp="label" :dropdownMatchSelectWidth="false"
                        :fieldNames="{ value: 'userCode' }" />
                </a-form-item>
            </div>
        </template>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useStore } from 'vuex'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { flowModuleApi, flowEngineApi } from '@/api'
import { Modal, Form } from '@/components'
import { developFlowItems } from '../../form_items'

const props = defineProps({
    parent: Object,
    userOptions: Array,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const moduleId = computed(() => route.query.moduleId || '')
const loading = ref(false)
const formData = reactive({})
const listParams = reactive({
    listVariables: [],
    listStages: [],
    listRoles: [],
    listOrganizes: [],
})
const after = async read => {
    const { flowCode, flowName } = props.parent
    Object.assign(formData, {
        flowCode,
        flowName,
        variables: {},
        stages: {},
        roles: {},
        organizes: {},
    })
    await Promise.allSettled([
        reloadParams('listVariables'),
        reloadParams('listStages'),
        reloadParams('listRoles'),
        reloadParams('listOrganizes'),
    ])
    read()
}
const reloadParams = async key => {
    const { code, data: { objList } = {} } = await flowModuleApi[key]({
        moduleId: moduleId.value,
        pageSize: -1,
    })
    if (code === 0) {
        listParams[key] = objList
    }
}
const submit = async () => {
    await FormRef.value.Form.validate()
    loading.value = true
    const { code } = await flowEngineApi.createInstance(formData)
    if (code === 0) {
        message.success('保存成功')
        emits('ok')
        return true
    }
    loading.value = false
}
const close = () => {
    FormRef.value?.Form.resetFields()
    loading.value = false
}
</script>

<style scoped lang="less">
.params {
    display: flex;
    margin: 10px 0;
    flex-wrap: wrap;

    .ant-form-item {
        margin: 0;
        flex: 0 0 50%;
    }
}
</style>