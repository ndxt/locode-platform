<template>
    <Modal :title="`${row ? '修改' : '新建'}文档`" :width="450" :after="after" :submit="submit" :close="close">
        <template #icon>
            <EditOutlined v-if="row" class="blue" />
            <a-button v-else class="green">新建</a-button>
        </template>
        <Form ref="FormRef" :items="toolbarItems.setHelpItem({ treeData: treeOptions })" :data="formData"
            :disabled="loading" :labelCol="{ span: 5 }" />
    </Modal>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { cloneDeep } from 'lodash'
import { helpApi } from '@/api'
import { getCache, flatTree, buildTree } from '@/utils'
import { Form, Modal } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
    row: Object,
    parent: Object,
    treeData: { type: Array, default: () => [] },
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const route = useRoute()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const moduleId = computed(() => route.query.moduleId)
const loading = ref(false)
const formData = reactive({})
const treeOptions = ref([])
const after = async read => {
    const { applicationId, appName } = appInfo.value
    const { row, parent, treeData } = props
    Object.assign(formData, {
        topUnit: userInfo.topUnit,
        applicationId,
        appName,
        moduleId: moduleId.value,
    })
    treeOptions.value = cloneDeep(treeData)
    if (row) {
        const { code, data } = await helpApi.get(row.docId)
        if (code === 0 && data) {
            Object.assign(formData, data)
            disabledTree(data.docId)
        }
    } else {
        Object.assign(formData, { parentDocId: parent.docId })
    }
    read()
}
// 有点臃肿，先这样吧
const disabledTree = docId => {
    treeOptions.value = flatTree(treeOptions.value)
    treeOptions.value.forEach(v => v.disabled = v.docId === docId)
    disabledSub(treeOptions.value, docId)
    treeOptions.value = buildTree(treeOptions.value, {
        key: 'docId',
        parentKey: 'parentDocId',
    })
}
const disabledSub = (data, pid) => {
    data.forEach(v => {
        if (pid === v.parentDocId) {
            v.disabled = true
            disabledSub(data, v.docId)
        }
    })
}
const submit = async () => {
    await FormRef.value.Form.validateFields()
    loading.value = true
    const { code } = await (props.row ? helpApi.set(formData) : helpApi.add(formData))
    if (code === 0) {
        message.success('保存成功')
        emits('ok', formData)
        return true
    }
    loading.value = false
}

const close = () => {
    FormRef.value?.Form.resetFields()
    loading.value = false
}
</script>
