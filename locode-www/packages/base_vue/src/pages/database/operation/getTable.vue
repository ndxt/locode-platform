<template>
    <Modal :title="`数据库（${database.resourceName}）元数据`" wrapClassName="full-modal" :after="after"
        :bodyStyle="{ flexDirection: 'column' }">
        <template #icon>
            <a-tooltip title="元数据" placement="left">
                <HddOutlined class="purple" />
            </a-tooltip>
        </template>
        <Form layout="inline" :items="reloadTableItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetTable :database="database" @ok="reload" />
                <a-dropdown>
                    <a-button class="purple" style="margin-left: 5px;">批量
                        <DownOutlined />
                    </a-button>
                    <template #overlay>
                        <a-menu>
                            <a-radio-group v-model:value="batchParams.filterType" style="padding: 8px 10px;">
                                <a-radio value="select">选中</a-radio>
                                <a-radio value="database">全部</a-radio>
                            </a-radio-group>
                            <a-menu-item v-if="batchParams.filterType === 'select' && !batchParams.selected.length"
                                disabled>
                                <div style="padding: 5px 10px; margin: 0 5px; text-align: center;">请至少选择一张表</div>
                            </a-menu-item>
                            <template v-else>
                                <a-menu-item v-if="batchParams.filterType === 'database'">
                                    <a-popconfirm title="发布全部表？" @confirm="publish">
                                        <div style="padding: 5px 10px; margin: 0 5px;">发布表</div>
                                    </a-popconfirm>
                                </a-menu-item>
                                <a-menu-item>
                                    <SetTableAttr :batchParams="batchParams" @ok="reload" />
                                </a-menu-item>
                                <a-menu-item>
                                    <!-- <BatchMetadataFieldOperation :batchParam="batchParam" @ok="reload" /> -->
                                </a-menu-item>
                                <a-menu-item>
                                    <SetTableField :batchParams="batchParams" @ok="reload" />
                                </a-menu-item>
                                <a-menu-item>
                                    <!-- <BatchMetadataDelFieldOperation :batchParam="batchParam" @ok="reload" /> -->
                                </a-menu-item>
                            </template>
                        </a-menu>
                    </template>
                </a-dropdown>
                <a-dropdown>
                    <a-button style="margin-left: 10px;">导入
                        <DownOutlined />
                    </a-button>
                    <template #overlay>
                        <!-- <a-menu>
                                    <a-menu-item>
                                        <a-upload v-model:fileList="tableData.file" class="upload-ts" accept=".json"
                                            :headers="headers" :action="importTableUrl(db.resourceId)"
                                            :beforeUpload="() => true" :remove="() => tableData.file = []"
                                            @change="({ file }) => changeFile(file, tableData)">
                                            TableStore表
                                        </a-upload>
                                    </a-menu-item>
                                    <a-menu-item>
                                        <a-upload v-model:fileList="relData.file" class="upload-ts" accept=".json"
                                            :headers="headers" :action="importRelUrl(db.resourceId)"
                                            :beforeUpload="() => true" :remove="() => relData.file = []"
                                            @change="({ file }) => changeFile(file, relData)">
                                            TableStore关系
                                        </a-upload>
                                    </a-menu-item>
                                    <a-menu-item>
                                        <SetMetadataImportPDMOperation :resourceId="db.resourceId" @ok="reload" />
                                    </a-menu-item>
                                </a-menu> -->
                    </template>
                </a-dropdown>
                <a-button @click="download" style="margin-left: 10px;">导出</a-button>
                <!-- <RollbackMetadataOperation @ok="reload" /> -->
            </template>
        </Form>
        <Table ref="TableRef" column="resourceTableColumn" :query="tableApi.list" :selection="{ type: 'checkbox' }"
            @select="rows => batchParams.selected = rows">
            <template #tableType="row">
                <a-tag :bordered="false" :color="tableType[row.tableType]?.color">
                    {{ tableType[row.tableType]?.text }}
                </a-tag>
            </template>
            <template #publishStatus="row">
                <a-tag :bordered="false" :color="tableStatus[row.publishStatus]?.color">
                    {{ tableStatus[row.publishStatus]?.text }}
                </a-tag>
            </template>
            <template #operation="row">
                <!-- <EditMetadataOperation v-if="['W', 'S'].includes(row.tableStatus)" :row="row" @ok="reload" /> -->
                <EditTable v-if="['W', 'S'].includes(row.tableStatus)" :database="database" :row="row" @ok="reload" />
                <!-- <SetMetadataViewOperation v-else-if="row.tableType === 'V'" isEdit :row="row" @ok="reload" /> -->
                <PublishTable v-if="['N', 'W'].includes(row.tableStatus)" :database="database" :row="row"
                    @ok="reload" />
                <!-- <ResetMetadataOperation v-if="row.tableType === 'T'" :row="row" @ok="reload" /> -->
                <a-popconfirm :title="`删除表（${row.tableLabelName}）？`" @confirm="remove(row)" placement="topRight">
                    <DeleteOutlined v-if="row.publishStatus === 'N'" class="red" />
                </a-popconfirm>
            </template>
        </Table>
        <template #footer>
            <a-button>关闭</a-button>
        </template>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { tableApi } from '@/api'
// import { getCache, checkLogin, timeToString } from '@/utils'
import { Modal, Form, Table } from '@/components'
import { reloadTableItem } from '../form_items'
import SetTable from './setTable.vue'
import EditTable from './editTable.vue'
import SetTableAttr from './setTableAttr.vue'
import SetTableField from './setTableField.vue'
// import DelTableField from './delTableField.vue'
import PublishTable from './publishTable.vue'

const props = defineProps({
    database: Object,
})
const TableRef = ref(null)
// const tableData = ref({})
// const relData = ref({})
// 
const tableType = {
    T: { text: '表', color: 'purple' },
    V: { text: '视图', color: 'blue' },
}
const tableStatus = {
    N: { text: '新建', color: 'green' },
    W: { text: '待发布', color: 'orange' },
    S: { text: '已发布', color: 'blue' },
}
const params = reactive({
    databaseId: props.database.resourceId,
})
const batchParams = reactive({
    resourceId: '',
    resourceName: '',
    filterType: 'select',
    selected: [],
})
const after = async read => {
    read()
    const { resourceId, resourceName } = props.database
    Object.assign(batchParams, { resourceId, resourceName })
    reload()
}
const reload = async () => {
    await nextTick()
    // selected.value = []
    await TableRef.value.reload(params)
}
const publish = async () => {
    const { code } = await tableApi.publishDatabase({ databaseId: props.database.resourceId })
    if (code === 0) {
        message.success('发布成功')
        await reload()
    }
}
// const batchParam = computed(() => {
//     const { resourceId, resourceName } = props.db
//     const res = {
//         isAll: filterType.value === 'database',
//         list: selected.value.map(m => (`${m.tableName}（${m.tableLabelName}）`)).join('\n'),
//         parentLabel: '数据库名',
//         parentName: resourceName,
//         params: { filterType: filterType.value },
//     }
//     if (res.isAll) res.params.resourceId = resourceId
//     else res.params.tableIds = selected.value.map(m => m.tableId)
//     return res
// })
// const headers = computed(() => {
//     return {
//         'x-auth-token': getCache('accessToken'),
//     }
// })
// const change = async (file, data) => {
//     if (file) {
//         await checkLogin({ data: file })
//         if (file.code === 0) {
//             message.success('导入成功')
//             await reload()
//         } else {
//             message.error('导入失败')
//         }
//     }
// }
// const changeFile = async (file, data) => {
//     if (file.status === 'removed') return false
//     if (file.status === 'done' && file.response) {
//         await change(file.response, data)
//     }
// }
const download = () => {
    // var a = document.createElement('a')
    // a.setAttribute('href', exportMetadata(props.db.resourceId))
    // a.click()
}
const remove = async ({ tableId }) => {
    const { code } = await tableApi.remove(tableId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

// watch(
//     () => Table.value,
//     async () => await reload(),
// )

// onMounted(() => {
//     reload()
// })

// provide('db', props.db)
</script>

<style scoped lang="less">
:deep(.ant-dropdown-menu-item) {
    padding: 0 !important;
}
</style>
