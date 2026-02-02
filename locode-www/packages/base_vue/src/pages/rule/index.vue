<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadRuleItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetRule v-if="isSA" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="resourceRuleColumn" :query="ruleApi.list">
            <template #operation="row">
                <template v-if="isSA && userInfo.topUnit === row.topUnit">
                    <SetRule :row="row" @ok="reload" />
                    <a-popconfirm :title="`删除规则（${row.formulaName}）？`" @confirm="remove(row)" placement="topRight">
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
import { ruleApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { reloadRuleItem } from './form_items'
import SetRule from './operation/setRule.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        '(like)ruleName_lk': params.ruleName
    })
}
const remove = async ({ ruleId }) => {
    const res = await ruleApi.remove(ruleId)
    if (res.data.code === 0) {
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
