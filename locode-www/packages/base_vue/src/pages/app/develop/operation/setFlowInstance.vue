<template>
    <Modal title="创建流程实例" :width="800" :after="after" :submit="submit" :close="close">
        <template #icon>
            <a-button class="green">新建</a-button>
        </template>
        <Form ref="FormRef" class="inline_form" :items="developFlowItems.setFlowInstanceItem" :data="formData"
            :disabled="loading" :labelCol="{ span: 6 }">
            <!-- <template #resourceUrl>
                <a-input v-model:value="formData.resourceUrl">
                    <template #suffix>
                        <SetUrl v-if="formData.resourceType === 'D'" @ok="url => formData.resourceUrl = url" />
                        <span v-else-if="formData.resourceType === 'H'" class="blue" @click="setSoap"
                            style="cursor: pointer;">设置为soap服务</span>
                    </template>
                </a-input>
            </template> -->
        </Form>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { flowModuleApi, flowEngineApi } from '@/api'
import { getCache } from '@/utils'
import { Modal, Form } from '@/components'
import { developFlowItems } from '../../form_items'

const props = defineProps({
    parent: Object,
})
const emits = defineEmits(['ok'])
const route = useRoute()
const FormRef = ref(null)
const userInfo = getCache('userInfo')
const moduleId = computed(() => route.query.moduleId || '')
const loading = ref(false)
const formData = reactive({})
const params = ref({
    moduleId: moduleId.value,
    pageSize: -1,
})
const list = reactive({
    variableList: [],
    stageList: [],
    roleList: [],
    organizeList: [],
})
const after = async read => {
    const { flowCode, flowName } = props.parent
    Object.assign(formData, { flowCode, flowName })
    await Promise.allSettled([
        reloadVariable(),
        reloadStage(),
        reloadRole(),
        reloadOrganize(),
    ])
    read()
}
const reloadVariable = async () => {
    const { code, data: { objList } = {} } = await flowModuleApi.listVariables(params.value)
    if (code === 0) {
        list.variableList = objList
    }
}
const reloadStage = async () => {
    const { code, data: { objList } = {} } = await flowModuleApi.listStages(params.value)
    if (code === 0) {
        list.stageList = objList
    }
}
const reloadRole = async () => {
    const { code, data: { objList } = {} } = await flowModuleApi.listRoles(params.value)
    if (code === 0) {
        list.roleList = objList
    }
}
const reloadOrganize = async () => {
    const { code, data: { objList } = {} } = await flowModuleApi.listOrganizes(params.value)
    if (code === 0) {
        list.organizeList = objList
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

<style scoped lang="less"></style>