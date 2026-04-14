<template>
    <a-table v-bind="$attrs" class="table_container" size="small" :loading="loading" :columns="columns"
        :dataSource="dataSource" :pagination="pagination" :rowSelection="selection ? rowSelection : null"
        :customRow="selection ? customRow : null" :expandedRowKeys="expandKeys" :scroll="{ y: true }"
        @resizeColumn="(w, c) => c.width = w" @change="change" @expand="expand">
        <template v-if="$attrs?.expandRowByClick" #expandIcon="{ record }">
            <CaretDownOutlined v-if="record.expand" />
            <CaretRightOutlined v-else />
        </template>
        <template v-if="$slots?.expandedRowRender" #expandedRowRender="{ record }">
            <slot name="expandedRowRender" :row="record" />
        </template>
    </a-table>
</template>

<script setup>
import { ref, reactive, computed, watch, useSlots } from 'vue'

const props = defineProps({
    column: { type: String, default: '' },
    trendsColumn: { type: Array, default: () => [] },
    query: { type: Function, default: async () => [] },
    data: { type: Array, default: null },
    selection: { type: Object, default: null },
    useOrder: { type: Boolean, default: true },
    banOperation: { type: Boolean, default: false },
})
const emits = defineEmits(['select', 'expand'])
const colData = reactive({})
const colJs = { ...import.meta.glob('@/pages/**/columns.js'), ...import.meta.glob('@/components/**/columns.js') }
for (const [key, module] of Object.entries(colJs)) {
    module().then(col => {
        Object.keys(col).forEach(name => {
            colData[name] = col[name].map(m => ({ ...m, ellipsis: true }))
            if (props.useOrder) {
                colData[name].unshift({ title: '', dataIndex: 'index', width: 40, align: 'center' }) // 默认添加序号列
            }
        })
    })
}
const slots = useSlots()
const columns = computed(() => {
    const { column, trendsColumn, useOrder, banOperation } = props
    let col = colData?.[column] ?? []
    if (trendsColumn && trendsColumn.length) {
        if (useOrder) {
            trendsColumn.unshift({ title: '', dataIndex: 'index', width: 40, align: 'center' })
        }
        col = trendsColumn
    }
    if (slots && Object.keys(slots).length) {
        Object.keys(slots).forEach(key => {
            const c = col.find(f => key === f.dataIndex)
            if (c) {
                c.customRender = ({ record }) => slots[key](record)
            }
        })
    }
    // 禁用操作列
    if (banOperation) {
        const i = col.findIndex(f => f.dataIndex === 'operation')
        if (i > 0) col.splice(i, 1)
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
    size: 'normal',
    // hideOnSinglePage: true,
})
const sequence = ref({
    sort: '',
    order: '',
})
const setKey = list => {
    if (!list || !list.length) return []
    list.forEach((v, i) => {
        i++
        v.key = i
        v.index = i
    })
    return list
}
const reload = async (params, page, sort) => {
    loading.value = true
    dataSource.value = []
    selectKeys.value = []
    expandKeys.value = []
    if (props.data) {
        dataSource.value = setKey(props.data)
    } else {
        parameter.value = params ?? parameter.value
        const { current: pageNo, pageSize } = page ?? pagination
        sequence.value = sort ?? sequence.value
        const { code, data } = await props.query({
            ...parameter.value,
            pageNo,
            pageSize,
            ...sequence.value,
        })
        if (code === 0) {
            const { objList, pageDesc = {} } = data
            dataSource.value = setKey(objList || data)
            if (dataSource.value.length) {
                const { totalRows } = pageDesc
                pagination.total = totalRows || 0
                if (props.selection && props.selection?.type === 'radio') {
                    selectKeys.value = [dataSource.value[0].key]
                    emits('select', [dataSource.value[0]])
                }
            }
        }
    }
    loading.value = false
    return dataSource.value
}
const change = ({ current, pageSize }, filters, { field, order }) => {
    pagination.current = current
    pagination.pageSize = pageSize
    pagination.total = 0
    if (field) {
        sequence.value.sort = order ? field : ''
        sequence.value.order = order ? order.replace('end', '') : ''
    }
    reload()
}
const selectKeys = ref([])
const rowSelection = computed(() => {
    return {
        ...props.selection,
        selectedRowKeys: selectKeys.value,
        onChange: (keys, rows) => {
            selectKeys.value = keys
            emits('select', rows)
        },
        // getCheckboxProps: rows => {
        //     return {
        //         disabled: rows.disabled,
        //     }
        // },
    }
})
const customRow = row => {
    return {
        onClick: () => {
            if (props.selection?.type === 'radio') {
                selectKeys.value = [row.key]
                emits('select', [row])
            }
        },
    }
}
const expandKeys = ref([])
const expand = (expand, record) => {
    if (record.children === undefined) {
        dataSource.value.forEach(v => v.expand = false)
        record.expand = expand
        expandKeys.value = [expand ? record.key : '']
    } else {
        if (expand) {
            expandKeys.value.push(record.key)
        } else {
            expandKeys.value.splice(expandKeys.value.indexOf(record.key), 1)
        }
    }
    emits('expand', record)
}

watch(() => props.data, value => {
    if (value) {
        dataSource.value = setKey(value)
    }
}, { immediate: true })
defineExpose({
    reload,
})
</script>

<style scoped lang="less">
:deep(.ant-table) {
    .to {
        cursor: pointer;
        color: #2db7f5;
        border-bottom: 1px solid transparent;
        overflow: hidden;
        text-overflow: ellipsis;

        &:hover {
            border-bottom-color: initial;
        }
    }
}

:deep(.ant-table-header) {
    flex: none;
}

:deep(.ant-table-tbody) {

    .anticon:not(.mark_check) {
        font-size: 20px !important;
        margin: 0 5px;
    }

    .ant-tag {
        margin: 0 5px;
    }

    .ant-select {
        min-width: 0;

        .anticon {
            font-size: 12px !important;
            margin: 0;
        }
    }

    .open_span {
        display: inline;
        margin: 0
    }
}
</style>
<style lang="less">
.ant-table-wrapper {
    overflow: hidden;
    display: flex;

    .ant-spin-nested-loading,
    .ant-spin-container,
    .ant-table,
    .ant-table-container {
        width: 100%;
        display: flex;
    }

    .ant-table-container,
    .ant-spin-container {
        flex-direction: column;
    }

    .ant-table {
        overflow: hidden;
    }

    .ant-pagination {
        flex: none;
        overflow: initial;
    }
}
</style>