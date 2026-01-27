<template>
    <ModalTool :title="`数据库 (${db.databaseName}) 的元数据`" wrapClassName="full-modal" :footer="null"
        :bodyStyle="{ display: 'flex', overflow: 'hidden' }" :closeable="false" :mask="false">
        <template v-slot:button>
            <TipTool title="元数据">
                <DatabaseOutlined />
            </TipTool>
        </template>

        <div class="container">
            <div class="search">
                <a-form ref="Form" :model="params">
                    <a-form-item ref="likeTableNameOrLabel" name="likeTableNameOrLabel" label="名称">
                        <a-input v-model:value="params.likeTableNameOrLabel" placeholder="请输入名称" allowClear
                            @pressEnter="reload" />
                    </a-form-item>
                    <a-form-item ref="tableType" name="tableType" label="类型">
                        <a-select v-model:value="params.tableType" :options="typeOptions" placeholder="请选择类型"
                            @change="reload" />
                    </a-form-item>
                    <div class="btn">
                        <a-button type="primary" @click="reload">
                            <SearchOutlined />搜索
                        </a-button>
                        <a-dropdown>
                            <a-button class="add-menu">新增
                                <DownOutlined />
                            </a-button>
                            <template #overlay>
                                <a-menu>
                                    <a-menu-item>
                                        <AddMetadataOperation isNew @reload="reload" />
                                    </a-menu-item>
                                    <a-menu-item>
                                        <SetMetadataViewOperation @ok="reload" />
                                    </a-menu-item>
                                </a-menu>
                            </template>
                        </a-dropdown>
                        <a-dropdown>
                            <a-button class="batch-menu">批量操作
                                <DownOutlined />
                            </a-button>
                            <template #overlay>
                                <a-menu>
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
                                    </template>
                                </a-menu>
                            </template>
                        </a-dropdown>
                        <a-dropdown>
                            <a-button class="import-menu">导入
                                <ImportOutlined />
                            </a-button>
                            <template #overlay>
                                <a-menu>
                                    <a-menu-item>
                                        <a-upload v-model:fileList="tableData.file" class="upload-ts" accept=".json"
                                            :headers="headers" :action="importTableUrl(db.databaseCode)"
                                            :beforeUpload="() => true" :remove="() => tableData.file = []"
                                            @change="({ file }) => changeFile(file, tableData)">
                                            TableStore表
                                        </a-upload>
                                    </a-menu-item>
                                    <a-menu-item>
                                        <a-upload v-model:fileList="relData.file" class="upload-ts" accept=".json"
                                            :headers="headers" :action="importRelUrl(db.databaseCode)"
                                            :beforeUpload="() => true" :remove="() => relData.file = []"
                                            @change="({ file }) => changeFile(file, relData)">
                                            TableStore关系
                                        </a-upload>
                                    </a-menu-item>
                                    <a-menu-item>
                                        <SetMetadataImportPDMOperation :databaseCode="db.databaseCode" @ok="reload" />
                                    </a-menu-item>
                                </a-menu>
                            </template>
                        </a-dropdown>
                        <a-button class="download" @click="download">导出
                            <ExportOutlined />
                        </a-button>
                        <RollbackMetadataOperation @ok="reload" />
                    </div>
                </a-form>
            </div>

            <TableTool isPage isChoice ref="Table" columnName="metadataColumn" queryName="getListCombineTables"
                rowSelectionType="checkbox" @choice="data => selected = data" @change="selected = []">
                <template v-slot:tableState="row">{{ tableState[row.state] || '暂无' }}</template>
                <template v-slot:tableType="row">{{ row.tableType === 'T' ? '表' : '视图' }}</template>
                <template v-slot:recordDate="row">{{ setDate(row.recordDate || row.lastModifyDate) }}</template>
                <template v-slot:optMethod="row">
                    <EditMetadataOperation v-if="['UPDATE', 'RELEASED', 'UNCHANGED'].includes(row.state)" :row="row"
                        @reload="reload(true)" />
                    <ResetMetadataOperation v-if="row.tableType === 'T'" :row="row" @reload="reload(true)" />
                    <SetMetadataViewOperation v-else-if="row.tableType === 'V'" isEdit :row="row" @ok="reload(true)" />
                    <Publish v-if="['NEW', 'UPDATE'].includes(row.state)" :row="row" @reload="reload(true)" />
                    <!-- <PreviewData v-if="row.state !== 'NEW'" :row="row" /> -->
                    <ConfirmTool :title="`确认删除表名 [${row.tableLabelName}] ？`" placement="topRight" @submit="remove(row)">
                        <DeleteOutlined v-if="row.state === 'NEW'" style="margin: 0 !important;" />
                    </ConfirmTool>
                </template>
            </TableTool>
        </div>
    </ModalTool>
</template>

<script setup>
import { ref, computed, provide, watch } from 'vue'
import { useRoute } from 'vue-router'
import { message } from 'ant-design-vue'
import { importTableUrl, importRelUrl, batchPublish, exportMetadata, deleteMdtableData } from '../../api/metadata'
import { checkLogin, timeToString } from '../commons/utils'
import AddMetadataOperation from './AddMetadataOperation.vue'
import SetMetadataViewOperation from './SetMetadataViewOperation.vue'
import SetMetadataFieldOperation from './SetMetadataFieldOperation.vue'
import BatchMetadataAttrOperation from './BatchMetadataAttrOperation.vue'
import BatchMetadataFieldOperation from './BatchMetadataFieldOperation.vue'
import BatchMetadataDelFieldOperation from './BatchMetadataDelFieldOperation.vue'
import SetMetadataImportPDMOperation from './SetMetadataImportPDMOperation.vue'
import RollbackMetadataOperation from './RollbackMetadataOperation.vue'
import EditMetadataOperation from './EditMetadataOperation.vue'
import ResetMetadataOperation from './ResetMetadataOperation.vue'
import Publish from './Publish.vue'
import PreviewData from '../source/meta/PreviewData.vue'

const props = defineProps({
    db: Object,
})

const route = useRoute()
const Form = ref(null)
const Table = ref(null)
const tableData = ref({})
const relData = ref({})
const filterType = ref('select')
const selected = ref([])
const unselected = computed(() => filterType.value === 'select' && !selected.value.length)
const batchParam = computed(() => {
    const { databaseCode, databaseName } = props.db
    const res = {
        isAll: filterType.value === 'database',
        list: selected.value.map(m => (`${m.tableName}（${m.tableLabelName}）`)).join('\n'),
        parentLabel: '数据库名',
        parentName: databaseName,
        params: { filterType: filterType.value },
    }
    if (res.isAll) res.params.databaseCode = databaseCode
    else res.params.tableIds = selected.value.map(m => m.tableId)
    return res
})
const headers = computed(() => {
    return {
        'x-auth-token': localStorage.getItem('accessToken'),
    }
})
const params = ref({
    databaseCode: props.db.databaseCode || route.query.databaseCode || '',
    likeTableNameOrLabel: '',
    tableType: '',
})
const typeOptions = [
    { value: '', label: '全部' },
    { value: 'T', label: '表' },
    { value: 'V', label: '视图' },
]
const tableState = { NEW: '新建', UPDATE: '未发布', RELEASED: '已发布', UNCHANGED: '已发布' }
const reload = async isCurrentPageNo => {
    selected.value = []
    Table.value && await Table.value.reload({
        params: params.value,
        isCurrentPageNo: isCurrentPageNo === true,
    })
}
const changeFile = async (file, data) => {
    if (file.status === 'removed') return false
    if (file.status === 'done' && file.response) {
        await checkLogin({ data: file.response })
        if (file.response.code === 0) {
            data.file = [file]
            message.success('导入成功')
            await reload()
        } else {
            data.file.pop()
            message.error('导入失败')
        }
    }
}
const download = () => {
    var a = document.createElement('a')
    a.setAttribute('href', exportMetadata(props.db.databaseCode))
    a.click()
}
const publish = async () => {
    const filter = { filterType: filterType.value }
    if (filterType.value === 'database') {
        filter.databaseCode = props.db.databaseCode
    } else {
        filter.tableIds = selected.value.map(m => m.tableId)
    }
    const { data } = await batchPublish({ filter })
    if (data.code !== 0) return
    message.success('批量发布成功')
    await reload(true)
}
const setDate = val => {
    if (!val) return ''
    return timeToString(val)
}
const remove = async row => {
    const { data } = await deleteMdtableData(row.tableId)
    if (data.code !== 0) return
    message.success('删除成功')
    await reload()
}

watch(
    () => Table.value,
    async () => await reload(),
)
provide('db', props.db)
</script>

<style lang="less" scoped>
@import '../configs/theme.less';

.container {
    flex: auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .search {
        margin-bottom: 15px;
        display: flex;
        justify-content: flex-end;

        .ant-form {
            display: flex;
            flex-wrap: wrap;

            .ant-form-item {
                width: 250px;
                margin: 0 0 0 10px;
            }

            .btn {
                display: flex;

                >* {
                    margin-left: 10px;
                }

                .add-menu,
                .batch-menu,
                .import-menu {
                    color: #00bc6a;
                    cursor: default;
                    border-color: #00bc6a;
                }

                .batch-menu {
                    color: #80007f;
                    border-color: #80007f;
                }

                .import-menu {
                    color: #FE9901;
                    border-color: #FE9901;
                }

                .upload-ts .ant-upload {
                    display: block;
                }

                .download {
                    color: #116dff;
                    border-color: #116dff;
                }
            }
        }
    }
}
</style>
