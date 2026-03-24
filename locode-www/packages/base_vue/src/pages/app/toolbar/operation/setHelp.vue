<template>
    <Modal :title="`${row?.docId ? '修改' : '新建'}文档`" :width="420" :after="after" :submit="submit" :close="close">
        <template #icon>
            <a-button v-if="buttonText" size="small" type="primary">{{ buttonText }}</a-button>
            <EditOutlined v-else-if="row?.docId" class="blue" />
            <a-tooltip v-else title="新建文档">
                <PlusOutlined class="green" />
            </a-tooltip>
        </template>
        <a-form ref="FormRef" :model="formData" layout="vertical">
            <a-form-item label="文档标题" name="docTitle" :rules="[{ required: true, message: '请输入文档标题' }]">
                <a-input v-model:value="formData.docTitle" :maxlength="100" allowClear />
            </a-form-item>
            <a-form-item label="上级文档" name="parentDocId">
                <a-select v-model:value="formData.parentDocId" :options="parentOptions" showSearch
                    :filterOption="filterOption" />
            </a-form-item>
        </a-form>
    </Modal>
</template>

<script setup>
import { reactive, ref, computed } from 'vue'
import { useRoute } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { helpApi } from '@/api'
import { getCache, flatTree } from '@/utils'
import { Modal } from '@/components'

const props = defineProps({
    row: Object,
    treeData: { type: Array, default: () => [] },
    parentDocId: { type: String, default: '' },
    buttonText: { type: String, default: '' },
})
const emits = defineEmits(['ok'])
const route = useRoute()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const FormRef = ref(null)
const formData = reactive({
    docId: '',
    applicationId: '',
    topUnit: '',
    moduleId: '',
    parentDocId: '',
    ownerUser: '',
    openEdit: true,
    docOrder: undefined,
    docTitle: '',
})
const flatDocs = computed(() => flatTree(props.treeData))
const docMap = computed(() => new Map(flatDocs.value.map(doc => [doc.docId, doc])))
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

const after = async read => {
    const defaultParentDocId = props.row?.parentDocId || props.parentDocId || ''
    Object.assign(formData, {
        docId: '',
        applicationId: appInfo.value.applicationId,
        topUnit: userInfo.topUnit,
        moduleId: route.query.moduleId || '',
        parentDocId: defaultParentDocId,
        ownerUser: '',
        openEdit: true,
        docOrder: undefined,
        docTitle: '',
    })
    if (props.row?.docId) {
        const { code, data } = await helpApi.get(props.row.docId)
        if (code === 0 && data) {
            Object.assign(formData, {
                docId: data.docId,
                applicationId: data.applicationId,
                topUnit: data.topUnit,
                moduleId: data.moduleId || '',
                parentDocId: data.parentDocId || '',
                ownerUser: data.ownerUser || '',
                openEdit: data.openEdit,
                docOrder: data.docOrder,
                docTitle: data.docTitle || '',
            })
        }
    }
    read()
}

const submit = async () => {
    await FormRef.value?.validate()
    const payload = {
        docId: formData.docId,
        applicationId: formData.applicationId,
        topUnit: formData.topUnit,
        moduleId: formData.moduleId || '',
        parentDocId: formData.parentDocId || '',
        ownerUser: formData.ownerUser || '',
        openEdit: formData.openEdit,
        docOrder: formData.docOrder,
        docTitle: String(formData.docTitle || '').trim(),
    }
    const { code } = await (props.row?.docId ? helpApi.set(payload) : helpApi.add(payload))
    if (code === 0) {
        message.success('保存成功')
        emits('ok', payload)
        return true
    }
    return false
}

const close = () => {
    FormRef.value?.clearValidate?.()
}
</script>
