<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadDatabaseItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetDatabase v-if="isSA" @reload="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="resourceDatabaseColumn" :query="dictApi.list">
            <template #databaseName="row">
                <a-tooltip v-if="row.sourceType === 'database'" title="元数据" placement="left">
                    <div class="blue to">{{ row.databaseName }}</div>
                </a-tooltip>
                <template v-else>{{ row.databaseName }}</template>
            </template>
            <!-- <template #sourceType="row">
                <DictSelect v-model:value="row.sourceType" readonly catalogCode="databaseType" />
            </template> -->
            <template #operation="row">
                <!-- <EditDataBaseInfo :readonly="!isSA" :databaseCode="row.databaseCode" @reload="reload" /> -->
                <template v-if="isSA">
                    <SetDatabase :row="row" @ok="reload" />
                    <a-tooltip title="元数据">
                        <HddOutlined class="purple" />
                    </a-tooltip>
                    <!-- <SetMetadataOperation v-if="row.sourceType === 'database'" :db="row" /> -->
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
import { getCache } from '@/utils'
import { Form, Table, DictSelect } from '@/components'
import { reloadDatabaseItem } from './form_items'
import SetDatabase from './operation/setDatabase.vue'
// import addDataBaseInfo from '../operations/AddDataBaseInfo.vue'
// import EditDataBaseInfo from '../operations/EditDataBaseInfo.vue'
// import SetMetadataOperation from '../operations/SetMetadataOperation.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    const { databaseName, sourceType, applicationId } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        '(like)databaseName_lk': databaseName,
        sourceType,
        applicationId,
    })
}
const remove = async ({ databaseCode }) => {
    const { code } = await dictApi.remove({
        topUnit: userInfo.topUnit,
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
}
</style>
