<template>
    <Modal :title="`${row ? '修改' : '新建'}字段数据`" :width="600" :after="after" :submit="submit" :close="close">
        <template #icon>
            <EditOutlined v-if="row" class="blue" />
            <a-button v-else size="small" class="green">新建</a-button>
        </template>
        <Form ref="FormRef" :items="setFieldDataItem({ fieldItems })" :data="formData" :disabled="loading"
            :labelCol="{ span: 8 }" />
    </Modal>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { metaDataApi } from '@/api'
import { Modal, Form } from '@/components'
import { setFieldDataItem } from '../form_items'

const props = defineProps({
    parent: Object,
    fieldOptions: Array,
    row: Object,
})
const emits = defineEmits(['ok'])
const FormRef = ref(null)
const fieldItems = computed(() => {
    return props.fieldOptions.map(({ columnName, fieldLabelName, fieldType }) => ({
        key: columnName,
        label: columnName,
        type: ['integer', 'long', 'float', 'double'].includes(fieldType) ? 'InputNumber' : 'Input',
        property: { size: 'small', placeholder: fieldLabelName || columnName },
    }))
})
const loading = ref(false)
const formData = reactive({})
const after = async read => {
    const { parent, row } = props
    const { serviceId, tableId, tableName, tableLabelName } = parent
    Object.assign(formData, { serviceId, tableId, tableLabel: `${tableName}（${tableLabelName}）` })
    if (row) {
        Object.assign(formData, row)
    }
    read()
}
const submit = async () => {
    await FormRef.value.Form.validateFields()
    loading.value = true
    const { code } = await (props.row ? metaDataApi.set(formData) : metaDataApi.add(formData))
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

<style lang="less" scoped>
:deep(.ant-form-item) {
    margin-bottom: 5px !important;
}
</style>
