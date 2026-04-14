<template>
    <div class="panel_div">
        <Form layout="inline" :items="reloadLogItem({ reload })" :data="formData" @finish="reload" />
        <a-dropdown v-model:open="open" :trigger="['click']" @openChange="openChange">
            <a-button v-if="isSA" danger class="batch">批量删除</a-button>
            <template #overlay>
                <div class="remove_log">从
                    <a-date-picker v-model:value="date" :showToday="false" :allowClear="false"
                        :disabledDate="c => c && c > dayjs().subtract(90, 'day')" @change="querySum"
                        style="width: 120px;" /> 之前
                    <a-alert v-if="date" :message="`总共 ${sum} 条日志`" type="info">
                        <template #description>
                            <a-button danger size="small" :disabled="sum === 0" @click="removeLog">删除</a-button>
                        </template>
                    </a-alert>
                </div>
            </template>
        </a-dropdown>
        <Table ref="TableRef" expandRowByClick column="systemLogColumn" :query="logApi.list" @expand="loadLog">
            <template #optTime="row">{{ dayjs(row.optTime).format('YYYY-MM-DD HH:mm:ss') }}</template>
            <template #logLevel="row">{{ row.logLevel === '0' ? '操作日志' : '错误提示' }}</template>
            <template #expandedRowRender="{ row }">
                <a-spin v-if="row.loading" class="center" />
                <a-descriptions v-else-if="row.more" :column="2">
                    <a-descriptions-item label="日志编号">{{ row.more.logId }}</a-descriptions-item>
                    <a-descriptions-item label="操作时间">
                        {{ dayjs(row.more.optTime).format('YYYY-MM-DD HH:mm:ss') }}
                    </a-descriptions-item>
                    <a-descriptions-item label="操作用户">{{ row.more.userName }}</a-descriptions-item>
                    <a-descriptions-item label="操作模块">{{ row.more.moduleId }}</a-descriptions-item>
                    <a-descriptions-item label="操作信息">
                        {{ row.more.optContent }}
                        <br /><br />
                        {{ row.more.newValue }}
                    </a-descriptions-item>
                </a-descriptions>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { logApi } from '@/api'
import { formatDate } from '@/utils'
import { Form, Table } from '@/components'
import { reloadLogItem } from './form_items'

const TableRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const isSA = computed(() => store.getters.isSystem || store.getters.isAdmin);
const formData = reactive({
    topUnit: topUnit.value,
    date: [],
    logLevel: '0',
})
const reload = async () => {
    const params = Object.assign({}, formData)
    if (params.date.length) {
        params.optTime_ge = formatDate(params.date[0])
        params.optTime_lt = formatDate(params.date[1])
        delete params.date
    }
    await TableRef.value.reload({
        topUnit: params.topUnit,
        ...params,
    })
}
const open = ref(false)
const date = ref('')
const sum = ref(0)
const openChange = async open => {
    date.value = ''
    sum.value = 0
    if (open) {
        date.value = dayjs().subtract(90, 'day')
        await querySum()
    }
}
const querySum = async () => {
    sum.value = 0
    const { code, data } = await logApi.list({
        userCode: formData.userCode,
        topUnit: formData.topUnit,
        logLevel: '0',
        optTimeEnd: date.value && formatDate(date.value),
    })
    if (code === 0) {
        sum.value = data.pageDesc.totalRows
    }
}
const removeLog = async () => {
    const { code } = await logApi.remove(date.value && formatDate(date.value))
    if (code === 0) {
        message.success('删除成功')
        open.value = false
        await reload()
    }
}
const loadLog = async row => {
    if (!row.more) {
        row.loading = true
        const { code, data } = await logApi.get(row.logId)
        if (code === 0) {
            row.more = data
        }
        row.loading = false
    }
}

onMounted(reload)
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;

    .batch {
        width: fit-content;
        margin: 10px 0;
    }
}

.remove_log {
    border-radius: 5px;
    padding: 10px;
    box-shadow: 0 0 10px #ccc;
    background: #ff8d8d;

    :deep(.ant-alert) {
        margin-top: 10px;

        .ant-alert-content {
            text-align: center;

            .ant-alert-message {
                font-size: 14px;
            }
        }
    }
}

:deep(.ant-descriptions-item-label) {
    width: 100px;
}
</style>
