<template>
    <Form layout="inline" :items="settingItems.reloadDictItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetDict @ok="({ catalogCode }) => dispense({ resourceId: catalogCode })" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingDictColumn" :query="appApi.listDispense">
        <template #catalogType="row">{{ row.catalogType === 'L' ? '列表' : '树型' }}</template>
        <template #operation="row">
            <SetDict :row="row" @ok="reload" />
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { settingItems } from '../form_items'
import SetDict from '../../dict/operation/setDict.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})
const reload = async () => {
    const { catalogCode, catalogName, catalogType } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        applicationId: appInfo.value.applicationId,
        resourceType: '2',
        '(like)catalogCode_lk': catalogCode,
        '(like)catalogName_lk': catalogName,
        catalogType,
    })
}
const dispense = async ({ resourceId }) => {
    emits('ok', { resourceId, resourceType: '2', reload })
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
