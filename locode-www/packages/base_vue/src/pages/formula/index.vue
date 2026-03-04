<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadFormulaItem" :data="params" @finish="reload" style="margin-bottom: 10px">
            <template #operation>
                <SetFormula v-if="isSA" @ok="reload" />
            </template>
        </Form>
        <Table isPage ref="TableRef" column="resourceFormulaColumn" :query="formulaApi.list">
            <template #operation="row">
                <template v-if="isSA && userInfo.topUnit === row.topUnit">
                    <SetFormula :row="row" @ok="reload" />
                    <a-popconfirm :title="`删除表达式（${row.formulaName}）？`" @confirm="remove(row)" placement="topRight">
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
import { formulaApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { reloadFormulaItem } from './form_items'
import SetFormula from './operation/setFormula.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        '(like)formulaName_lk': params.formulaName
    })
}
const remove = async ({ formulaCode }) => {
    const { code } = await formulaApi.remove(formulaCode)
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
