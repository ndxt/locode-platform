<template>
    <div class="panel_div">
        <a-form :model="params" layout="inline" @finish="reload" style="margin-bottom: 10px">
            <a-form-item label="名称" name="databaseName">
                <a-input v-model:value="params.databaseName" allowClear />
            </a-form-item>
            <a-form-item label="类型" name="sourceType">
                <DictSelect v-model:value="params.sourceType" catalogCode="databaseType" @change="reload" />
            </a-form-item>
            <a-form-item label="所属应用" name="applicationId">
                <PageSelect v-model:value="params.applicationId" @change="reload" />
            </a-form-item>
            <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
            <!-- <addDataBaseInfo v-if="isSA" @reload="reload" /> -->
            <SetDatabase v-if="isSA" @ok="reload" />
        </a-form>
        <Table ref="TableRef" column="resourceDatabaseColumn" :query="dictApi.list">
            <template #databaseName="row">
                <a-tooltip v-if="row.sourceType === 'D'" title="元数据" placement="left">
                    <div class="blue to">{{ row.databaseName }}</div>
                </a-tooltip>
                <template v-else>{{ row.databaseName }}</template>
            </template>
            <template #sourceType="row">
                <DictSelect v-model:value="row.sourceType" readonly catalogCode="databaseType" />
            </template>
            <template #operation="row">
                <!-- <EditDataBaseInfo :readonly="!isSA" :databaseCode="row.databaseCode" @reload="reload" /> -->
                <template v-if="isSA">
                    <SetDatabase :row="row" @ok="reload" />
                    <!-- <SetMetadataOperation v-if="row.sourceType === 'D'" :db="row" /> -->
                    <a-popconfirm :title="`删除资源库（${row.databaseName}）？`" placement="topRight" @confirm="remove(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { dictApi } from '@/api'
import { DictSelect, PageSelect, Table } from '@/components'
import SetDatabase from './operation/setDatabase.vue'
// import addDataBaseInfo from '../operations/AddDataBaseInfo.vue'
// import EditDataBaseInfo from '../operations/EditDataBaseInfo.vue'
// import SetMetadataOperation from '../operations/SetMetadataOperation.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    const { databaseName, sourceType, applicationId } = params
    await TableRef.value.reload({
        topUnit: userInfo.value.topUnit,
        '(like)databaseName_lk': databaseName,
        sourceType,
        applicationId,
    })
}
const remove = async ({ databaseCode }) => {
    const { code } = await dictApi.remove({
        topUnit: userInfo.value.topUnit,
        databaseCode,
    })
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;

    .ant-form {

        .ant-input-affix-wrapper,
        .ant-select {
            width: 180px;
        }
    }
}
</style>
