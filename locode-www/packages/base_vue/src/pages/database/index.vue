<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadDatabaseItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetDatabase v-if="isSA" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="resourceDatabaseColumn" :query="serviceApi.list">
            <template #resourceType="row">
                <DictSelect v-model:value="row.resourceType" readonly catalogCode="DATABASE_CATEGORY" />
            </template>
            <template #operation="row">
                <template v-if="isSA">
                    <SetDatabase :row="row" @ok="reload" />
                    <GetTable v-if="row.resourceType === 'D'" :database="row" />
                    <a-popconfirm :title="`删除资源库（${row.resourceName}）？`" placement="topRight" @confirm="remove(row)">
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
import { serviceApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table, DictSelect } from '@/components'
import { reloadDatabaseItem } from './form_items'
import SetDatabase from './operation/setDatabase.vue'
import GetTable from './operation/getTable.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    const { resourceName, resourceType, applicationId } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        resourceType,
        applicationId,
        '(like)resourceName_lk': resourceName,
    })
}
const remove = async ({ resourceId }) => {
    const { code } = await serviceApi.remove(resourceId)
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
