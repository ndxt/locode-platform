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
                            <a-menu-item v-if="!tables.length">
                                <a-popconfirm title="批量发布全部表？" @confirm="publish">
                                    <div style="padding: 5px 10px; margin: 0 5px;">发布表</div>
                                </a-popconfirm>
                            </a-menu-item>
                            <a-menu-item>
                                <SetTableAttr :database="database" :tables="tables" @ok="reload" />
                            </a-menu-item>
                            <a-menu-item>
                                <EidtTableField useBatch :database="database" :tables="tables" @ok="reload" />
                            </a-menu-item>
                            <a-menu-item>
                                <SetTableField useBatch :database="database" :tables="tables" @ok="reload" />
                            </a-menu-item>
                            <a-menu-item>
                                <DelTableField :database="database" :tables="tables" @ok="reload" />
                            </a-menu-item>
                        </a-menu>
                    </template>
                </a-dropdown>
                <a-dropdown>
                    <a-button style="margin-left: 10px;">导入
                        <DownOutlined />
                    </a-button>
                    <template #overlay>
                        <a-menu>
                            <a-menu-item>
                                <a-form-item-rest>
                                    <Upload applicationId="locode" path="static" text="TableStore表" :ok="reload" />
                                </a-form-item-rest>
                            </a-menu-item>
                            <a-menu-item>
                                <a-form-item-rest>
                                    <Upload applicationId="locode" path="static" text="TableStore关系" :ok="reload" />
                                </a-form-item-rest>
                            </a-menu-item>
                            <a-menu-item>PDM</a-menu-item>
                        </a-menu>
                    </template>
                </a-dropdown>
                <a download :href="serviceApi.get(database.resourceId)">
                    <a-button style="margin-left: 10px;">导出</a-button>
                </a>
                <SetRollback :database="database" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="resourceTableColumn" :query="tableApi.list" :selection="{ type: 'checkbox' }"
            @select="rows => tables = rows">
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
                <EditTable v-if="row.publishStatus !== 'N'" :database="database" :row="row" @ok="reload" />
                <!-- <EditTable :database="database" :row="row" @ok="reload" /> -->
                <SetTable v-if="row.tableType === 'T'" :database="database" :row="row" @ok="reload" />
                <PublishTable v-if="['N', 'W'].includes(row.publishStatus)" :database="database" :row="row"
                    @ok="reload" />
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
import { ref, reactive, nextTick } from 'vue'
import { message } from 'ant-design-vue'
import { serviceApi, tableApi } from '@/api'
import { Modal, Form, Table, Upload } from '@/components'
import { reloadTableItem } from '../form_items'
import SetTable from './setTable.vue'
import EditTable from './editTable.vue'
import SetTableAttr from './setTableAttr.vue'
import SetTableField from './setTableField.vue'
import EidtTableField from './editTableField.vue'
import DelTableField from './delTableField.vue'
import PublishTable from './publishTable.vue'
import SetRollback from './setRollback.vue'

const props = defineProps({
    database: Object,
})
const TableRef = ref(null)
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
const tables = ref([])
const after = async read => {
    read()
    reload()
}
const reload = async () => {
    await nextTick()
    // tables.value = []
    await TableRef.value.reload(params)
}
const publish = async () => {
    const { code } = await tableApi.publishDatabase({ databaseId: props.database.resourceId })
    if (code === 0) {
        message.success('发布成功')
        await reload()
    }
}
const remove = async ({ tableId }) => {
    const { code } = await tableApi.remove(tableId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}
</script>

<style scoped lang="less">
:deep(.ant-dropdown-menu-item) {
    padding: 0 !important;
}
</style>
