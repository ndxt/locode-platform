<template>
    <div class="panel_div">
        <a-form :model="params" layout="inline" @finish="reload" style="margin-bottom: 10px">
            <a-form-item name="formulaName" label="名称">
                <a-input v-model:value="params.formulaName" allowClear />
            </a-form-item>
            <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
            <!-- <SetFormulaOperation v-if="isSA" @ok="reload" /> -->
        </a-form>
        <Table isPage ref="TableRef" column="resourceFormulaColumn" :query="formulaApi.list">
            <template #operation="row">
                <!-- <SetFormulaOperation isEdit :readonly="!isSA || userInfo.topUnit !== row.topUnit" :row="row"
                    @ok="reload" /> -->
                <a-popconfirm :title="`删除表达式（${row.formulaName}）？`" @confirm="remove(row)" placement="topRight">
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
import { formulaApi } from '@/api'
import { Table } from '@/components'
// import SetFormulaOperation from './operations/SetFormulaOperation.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.user.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    await TableRef.value.reload({
        '(like)formulaName_lk': params.formulaName
    })
}
const remove = async ({ formulaCode }) => {
    const res = await formulaApi.remove(formulaCode)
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
        .ant-input-affix-wrapper {
            width: 180px;
        }
    }
}
</style>
