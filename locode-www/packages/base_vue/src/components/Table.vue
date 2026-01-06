<template>
    <a-table v-bind="attrs" size="small" :loading="loading" :columns="columns" :dataSource="dataSource"
        :pagination="pagination" @change="change" />
</template>

<script setup>
import { ref, reactive, computed, useSlots, defineProps, defineExpose } from 'vue'

const props = defineProps({
    attrs: { type: Object, default: {} },
    column: { type: String, default: '', required: true },
    query: { type: Function, default: async () => [], required: true },
})
const colData = reactive({})
const colJs = import.meta.glob('@/pages/**/columns.js')
for (const [key, module] of Object.entries(colJs)) {
    module().then(col => {
        Object.keys(col).forEach(name => colData[name] = col[name])
    })
}
const slots = useSlots()
const columns = computed(() => {
    const col = colData?.[props.column] ?? []
    if (slots && Object.keys(slots).length) {
        Object.keys(slots).forEach(key => {
            const c = col.find(f => key === f.dataIndex)
            if (c) {
                c.customRender = ({ record }) => slots[key](record)
            }
        })
    }
    return col
})
const loading = ref(false)
const dataSource = ref([])
const parameter = ref({})
const pagination = reactive({
    current: 1,
    pageSize: 20,
    total: 0,
    showTotal: total => `总共 ${total} 条`,
    hideOnSinglePage: true,
})
const sequence = ref({
    sort: '',
    order: '',
})
const reload = async (params, page, sort) => {
    loading.value = true
    parameter.value = params ?? parameter.value
    const { current: pageNo, pageSize } = page ?? pagination
    sequence.value = sort ?? sequence.value
    const { code, data: { objList = [], pageDesc = {} } = {} } = await props.query({
        ...parameter.value,
        pageNo,
        pageSize,
        ...sequence.value,
    })
    if (code === 0) {
        dataSource.value = objList
        const { totalRows } = pageDesc
        pagination.total = totalRows || 0
        pagination.showSizeChanger = totalRows > 20
    }
    loading.value = false
    return dataSource.value
}
const change = ({ current, pageSize }, filters, { field, order }) => {
    pagination.current = current
    pagination.pageSize = pageSize
    pagination.total = 0
    if (field) {
        sequence.sort = order ? field : ''
        sequence.order = order ? order.replace('end', '') : ''
    }
    reload()
}

defineExpose({
    reload,
})
</script>

<style scoped lang="less">
:deep(.anticon) {
    font-size: 18px;
    margin: 0 5px;
}
</style>