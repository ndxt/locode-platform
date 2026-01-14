<template>
    <div class="panel_div">
        <a-form :model="params" layout="inline" @finish="reload" style="margin-bottom: 10px">
            <a-form-item name="ruleName" label="名称">
                <a-input v-model:value="params.ruleName" allowClear />
            </a-form-item>
            <a-form-item name="ruleType" label="类别">
                <DictSelect v-model="params.ruleType" catalogCode="checkRuleType" @change="reload" />
            </a-form-item>
            <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
            <!-- <SetRuleOperation v-if="isSA" @ok="reload" /> -->
        </a-form>
        <Table ref="TableRef" :customFunction="againSort" column="resourceRuleColumn" :query="ruleApi.list">
            <template #operation="row">
                <!-- <SetRuleOperation isEdit :readonly="!isSA || userInfo.topUnit !== row.topUnit" :row="row"
                    @ok="reload" /> -->
                <a-popconfirm :title="`删除规则（${row.formulaName}）？`" @confirm="remove(row)" placement="topRight">
                    <DeleteOutlined v-if="isSA && userInfo.topUnit === row.topUnit" class="red" />
                </a-popconfirm>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { ruleApi } from '@/api'
import { Table, DictSelect } from '@/components'
// import SetRuleOperation from './operations/SetRuleOperation.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.user.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    await TableRef.value.reload({
        '(like)ruleName_lk': params.ruleName
    })
}
const againSort = data => {
    if (data && Array.isArray(data) && data.length) {
        const temp = []
        data.forEach(v => v.topUnit === 'system' ? temp.push(v) : temp.unshift(v))
        return temp
    }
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

    .ant-form {

        .ant-input-affix-wrapper,
        .ant-select {
            width: 180px;
        }
    }
}
</style>
