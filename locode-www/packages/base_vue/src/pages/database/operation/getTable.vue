<template>
    <Modal :title="`数据库（${row.resourceName}）元数据`" wrapClassName="full-modal" :after="after"
        :bodyStyle="{ flexDirection: 'column' }">
        <template #icon>
            <a-tooltip title="元数据" placement="left">
                <HddOutlined class="purple" />
            </a-tooltip>
        </template>
        <Form layout="inline" :items="reloadTableItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <a-dropdown>
                    <a-button class="green">新建
                        <DownOutlined />
                    </a-button>
                    <template #overlay>
                        <a-menu>
                            <a-menu-item>
                                <SetTable :database="row" @ok="reload" />
                            </a-menu-item>
                            <a-menu-item>
                                <div style="width: 45px; padding: 5px 10px;">视图</div>
                                <!-- <SetMetadataViewOperation @ok="reload" /> -->
                            </a-menu-item>
                        </a-menu>
                    </template>
                </a-dropdown>
                <a-dropdown>
                    <a-button class="purple" style="margin-left: 10px;">批量操作
                        <DownOutlined />
                    </a-button>
                    <template #overlay>
                        <!-- <a-menu>
                            <a-radio-group v-model:value="filterType"
                                style="border-bottom: 1px solid #ddd; padding: 8px 10px;">
                                <a-radio value="select">选中</a-radio>
                                <a-radio value="database">全部</a-radio>
                            </a-radio-group>
                            <a-menu-item v-if="unselected" disabled>请至少选择一张表</a-menu-item>
                            <template v-else>
                                <a-menu-item>
                                    <ConfirmTool :title="`确认发布表？`" @submit="publish">
                                        <div>发布表</div>
                                    </ConfirmTool>
                                </a-menu-item>
                                <a-menu-item>
                                    <BatchMetadataAttrOperation :batchParam="batchParam" @ok="reload" />
                                </a-menu-item>
                                <a-menu-item>
                                    <BatchMetadataFieldOperation :batchParam="batchParam" @ok="reload" />
                                </a-menu-item>
                                <a-menu-item>
                                    <SetMetadataFieldOperation isBatch :batchParam="batchParam" @ok="reload" />
                                </a-menu-item>
                                <a-menu-item>
                                    <BatchMetadataDelFieldOperation :batchParam="batchParam" @ok="reload" />
                                </a-menu-item>
                                    </a-menu> -->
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
        <Table ref="TableRef" column="resourceTableColumn" :query="tableApi.list">
            <template #tableType="row">
                <a-tag :bordered="false" :color="tableType[row.tableType].color">
                    {{ tableType[row.tableType].text }}
                </a-tag>
            </template>
            <template #publishStatus="row">
                <a-tag :bordered="false" :color="tableStatus[row.publishStatus].color">
                    {{ tableStatus[row.publishStatus].text }}
                </a-tag>
            </template>
            <template #operation="row">
                <template v-if="isSA">
                    <!-- <EditMetadataOperation v-if="['W', 'S'].includes(row.tableStatus)" :row="row" @ok="reload" /> -->
                    <!-- <SetMetadataViewOperation v-else-if="row.tableType === 'V'" isEdit :row="row" @ok="reload" /> -->
                    <!-- <Publish v-if="['N', 'W'].includes(row.tableStatus)" :row="row" @ok="reload" /> -->
                    <!-- <ResetMetadataOperation v-if="row.tableType === 'T'" :row="row" @ok="reload" /> -->
                    <!-- <a-popconfirm :title="`删除表（${row.tableLabelName}）？`" @confirm="remove(row)" placement="topRight">
                        <DeleteOutlined v-if="row.tableStatus === 'N'" class="red" />
                    </a-popconfirm> -->
                </template>
            </template>
        </Table>
        <template #footer>
            <a-button>关闭</a-button>
        </template>
    </Modal>
</template>

<script setup>
import { ref, reactive, computed, provide, watch, onMounted, nextTick } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { tableApi } from '@/api'
// import { getCache, checkLogin, timeToString } from '@/utils'
import { Modal, Form, Table } from '@/components'
import { reloadTableItem } from '../form_items'
import SetTable from './setTable.vue'
// import SetMetadataViewOperation from './SetMetadataViewOperation.vue'
// import SetMetadataFieldOperation from './SetMetadataFieldOperation.vue'
// import BatchMetadataAttrOperation from './BatchMetadataAttrOperation.vue'
// import BatchMetadataFieldOperation from './BatchMetadataFieldOperation.vue'
// import BatchMetadataDelFieldOperation from './BatchMetadataDelFieldOperation.vue'
// import SetMetadataImportPDMOperation from './SetMetadataImportPDMOperation.vue'
// import RollbackMetadataOperation from './RollbackMetadataOperation.vue'
// import EditMetadataOperation from './EditMetadataOperation.vue'
// import ResetMetadataOperation from './ResetMetadataOperation.vue'
// import Publish from './Publish.vue'

const props = defineProps({
    row: Object,
})
// const route = useRoute()
const TableRef = ref(null)
// const tableData = ref({})
// const relData = ref({})
// const filterType = ref('select')
// const selected = ref([])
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
    databaseId: props.row.resourceId,
})
const after = async read => {
    read()
    reload()
}
const reload = async () => {
    await nextTick()
    // selected.value = []
    await TableRef.value.reload(params)
}
// const unselected = computed(() => filterType.value === 'select' && !selected.value.length)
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

const publish = async () => {
    // const filter = { filterType: filterType.value }
    // if (filterType.value === 'database') {
    //     filter.resourceId = props.db.resourceId
    // } else {
    //     filter.tableIds = selected.value.map(m => m.tableId)
    // }
    // const { data } = await batchPublish({ filter })
    // if (data.code !== 0) return
    // message.success('批量发布成功')
    // await reload(true)
}

// const setDate = val => {
//     if (!val) return ''
//     return timeToString(val)
// }

// const remove = async row => {
//     const { data } = await deleteMdtableData(row.tableId)
//     if (data.code !== 0) return
//     message.success('删除成功')
//     await reload()
// }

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
