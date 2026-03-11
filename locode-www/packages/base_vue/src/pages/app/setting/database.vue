<template>
    <Form layout="inline" :items="settingItems.reloadDatabaseItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <a-button class="orange" style="margin-right: 5px;" @click="create">一键生成文件数据库</a-button>
            <SetDatabase @ok="({ resourceId }) => dispense({ resourceId })" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingDatabaseColumn" :query="appApi.listDispense">
        <template #resourceType="row">
            <DictSelect v-model:value="row.sourceType" readonly catalogCode="DATABASE_CATEGORY" />
        </template>
        <template #operation="row">
            <SetDatabase :row="row" @ok="reload" />
            <GetTable v-if="row.sourceType === 'D'" :database="row" />
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { serviceApi, appApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table, DictSelect } from '@/components'
import { settingItems } from '../form_items'
import SetDatabase from '../../database/operation/setDatabase.vue'
import GetTable from '../../database/operation/getTable.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})
const reload = async () => {
    const { resourceName, sourceType } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        applicationId: appInfo.value.applicationId,
        resourceType: '1',
        '(like)resourceName_lk': resourceName,
        sourceType,
    })
}
const create = async () => {
    const { code, data } = await serviceApi.create(appInfo.value.applicationId)
    if (code === 0) {
        await dispense({ resourceId: data?.id })
    }
}
const dispense = async ({ resourceId }) => {
    emits('ok', { resourceId, resourceType: '1', reload })
}

onMounted(reload)
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
