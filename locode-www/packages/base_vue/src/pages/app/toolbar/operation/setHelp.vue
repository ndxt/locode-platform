<template>
    <Modal :title="`${row ? '修改' : '新建'}文档`" :width="450" :after="after" :submit="submit" :close="close">
        <template #icon>
            <EditOutlined v-if="row" class="blue" />
            <a-button v-else class="green">新建</a-button>
        </template>
        <Form ref="FormRef" :items="toolbarItems.setHelpItem({ parentOptions, filterOption })" :data="formData"
            :disabled="loading" :labelCol="{ span: 5 }" />
    </Modal>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { helpApi } from '@/api'
import { getCache, flatTree } from '@/utils'
import { Form, Modal } from '@/components'
import { toolbarItems } from '../../form_items'

const props = defineProps({
    row: Object,
    treeData: { type: Array, default: () => [] },
    parentDocId: { type: String, default: '' },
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
const flatDocs = computed(() => flatTree(props.treeData))
const docMap = computed(() => new Map(flatDocs.value.map(doc => [doc.docId, doc])))
const after = async read => {
    const { applicationId, appName } = appInfo.value
    const { row, parentDocId } = props
    Object.assign(formData, {
        topUnit: userInfo.topUnit,
        applicationId,
        appName,
        moduleId: moduleId.value,
    })
    if (row) {
        const { code, data } = await helpApi.get(row.docId)
        read()
        if (code === 0 && data) {
            Object.assign(formData, data)
        }
    } else {
        Object.assign(formData, { parentDocId })
    }
    read()
}
const childrenMap = computed(() => {
    const map = new Map()
    flatDocs.value.forEach(doc => {
        const parentDocId = doc.parentDocId || ''
        if (!map.has(parentDocId)) map.set(parentDocId, [])
        map.get(parentDocId).push(doc.docId)
    })
    return map
})

const blockedParentIds = computed(() => {
    const ids = new Set()
    if (!props.row?.docId) return ids
    ids.add(props.row.docId)
    const queue = [props.row.docId]
    while (queue.length) {
        const current = queue.shift()
        const children = childrenMap.value.get(current) || []
        children.forEach(childId => {
            if (!ids.has(childId)) {
                ids.add(childId)
                queue.push(childId)
            }
        })
    }
    return ids
})

const parentOptions = computed(() => {
    const options = [{ label: '根目录', value: '' }]
    flatDocs.value.forEach(doc => {
        if (!doc?.docId || blockedParentIds.value.has(doc.docId)) return
        let depth = 0
        let parentDocId = doc.parentDocId || ''
        while (parentDocId) {
            const parent = docMap.value.get(parentDocId)
            if (!parent) break
            depth += 1
            parentDocId = parent.parentDocId || ''
        }
        options.push({
            label: `${'　'.repeat(depth)}${doc.docTitle}`,
            value: doc.docId,
        })
    })
    return options
})

const filterOption = (input, option) =>
    String(option?.label || '').toLowerCase().includes(String(input || '').toLowerCase())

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
