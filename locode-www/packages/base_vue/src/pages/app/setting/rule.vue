<template>
    <Form layout="inline" :items="settingReloadRuleItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetRule @ok="({ ruleId }) => dispense({ resourceId: ruleId })" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingAppRuleColumn" :query="ruleApi.list">
        <template #ruleType="row">
            <DictSelect v-model:value="row.ruleType" readonly catalogCode="RULE_TYPE" />
        </template>
        <template #operation="row">
            <SetRule :row="row" @ok="reload" />
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, onMounted } from 'vue'
import { ruleApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table, DictSelect } from '@/components'
import { settingReloadRuleItem } from '../form_items'
import SetRule from '../../rule/operation/setRule.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const userInfo = getCache('userInfo')
const params = reactive({})
const reload = async () => {
    const { ruleName, ruleType } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        ruleType: ruleType,
        '(like)ruleName_lk': ruleName,
    })
}
const dispense = async ({ resourceId }) => {
    emits('ok', { resourceId, resourceType: '3', reload })
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
