<template>
    <Form layout="inline" :items="settingItems.reloadRuleItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetRule @ok="({ ruleId }) => dispense({ resourceId: ruleId })" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingRuleColumn" :query="appApi.listRules">
        <template #ruleType="row">
            <DictSelect v-model:value="row.ruleType" readonly catalogCode="RULE_TYPE" />
        </template>
        <template #operation="row">
            <SetRule :row="row" @ok="reload" />
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'
import { Form, Table, DictSelect } from '@/components'
import { settingItems } from '../form_items'
import SetRule from '../../rule/operation/setRule.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})
const reload = async () => {
    const { ruleName, ruleType } = params
    await TableRef.value.reload({
        topUnit: topUnit.value,
        applicationId: appInfo.value.applicationId,
        '(like)ruleName_lk': ruleName,
        ruleType,
    })
}
const dispense = async ({ resourceId }) => {
    emits('ok', { resourceId, resourceType: '3', reload })
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
