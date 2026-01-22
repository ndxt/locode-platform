<template>
    <div class="panel_div">
        <a-form :model="params" layout="inline" @finish="reload" style="margin-bottom: 10px">
            <a-form-item label="编码" name="catalogCode">
                <a-input v-model:value="params.catalogCode" allowClear />
            </a-form-item>
            <a-form-item label="名称" name="catalogName">
                <a-input v-model:value="params.catalogName" allowClear />
            </a-form-item>
            <a-form-item label="所属应用" name="applicationId">
                <PageSelect v-model:value="params.applicationId" @change="reload" />
            </a-form-item>
            <a-form-item label="类别" name="catalogType">
                <a-select v-model:value="params.catalogType" @change="reload">
                    <a-select-option value="L">列表</a-select-option>
                    <a-select-option value="T">树型</a-select-option>
                </a-select>
            </a-form-item>
            <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
            <SetDict v-if="isSA" @ok="reload" />
        </a-form>
        <Table ref="TableRef" column="resourceDictColumn" :query="dictApi.list">
            <template #catalogType="row">{{ row.catalogType === 'L' ? '列表' : '树型' }}</template>
            <template #operation="row">
                <template v-if="isSA">
                    <SetDict :row="row" @ok="reload" />
                    <a-popconfirm v-if="!['S', 'F'].includes(row.catalogStyle)" :title="`删除字典（${row.catalogName}）？`"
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
import { Table, PageSelect } from '@/components'
import SetDict from './operation/setDict.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    const { catalogCode, catalogName, applicationId, catalogType } = params
    await TableRef.value.reload({
        topUnit: userInfo.value.topUnit,
        '(like)catalogCode_lk': catalogCode,
        '(like)catalogName_lk': catalogName,
        applicationId,
        catalogType,
    })
}
const remove = async ({ catalogCode }) => {
    const { code } = await dictApi.remove({
        topUnit: userInfo.value.topUnit,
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

    .ant-form {

        .ant-input-affix-wrapper,
        .ant-select {
            width: 180px;
        }
    }
}
</style>
