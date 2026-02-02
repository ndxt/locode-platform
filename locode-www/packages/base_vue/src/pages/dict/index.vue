<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadDictItem({ reload })" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetDict v-if="isSA" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="resourceDictColumn" :query="dictApi.list">
            <template #catalogType="row">{{ row.catalogType === 'L' ? '列表' : '树型' }}</template>
            <template #operation="row">
                <template v-if="isSA">
                    <SetDict :row="row" @ok="reload" />
                    <a-popconfirm v-if="!['S', 'F'].includes(row.catalogStyle)" :title="`删除字典�?{row.catalogName}）？`"
                        @confirm="remove(row)" placement="topRight">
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
import { Form, Table } from '@/components'
import { reloadDictItem } from './form_items'
import SetDict from './operation/setDict.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    const { catalogCode, catalogName, applicationId, catalogType } = params
    await TableRef.value.reload({
        topUnit: userInfo.topUnit,
        '(like)catalogCode_lk': catalogCode,
        '(like)catalogName_lk': catalogName,
        applicationId,
        catalogType,
    })
}
const remove = async ({ catalogCode }) => {
    const { code } = await dictApi.remove({
        topUnit: userInfo.topUnit,
        catalogCode,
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
