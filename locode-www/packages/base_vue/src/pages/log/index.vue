<template>
    <div class="panel_div">
        <a-form :model="formData" layout="inline" @finish="reload">
            <a-form-item name="userCode" label="操作用户">
                <UserSelect v-model="formData.userCode" @change="reload" style="width: 180px;" />
            </a-form-item>
            <a-form-item name="optId" label="操作模块">
                <a-input v-model:value="formData.optId" @pressEnter="reload" />
            </a-form-item>
            <a-form-item name="optMethod" label="操作方法">
                <a-input v-model:value="formData.optMethod" @pressEnter="reload" />
            </a-form-item>
            <a-form-item name="date" label="操作时间">
                <a-range-picker v-model:value="formData.date" format="YYYY-MM-DD" @change="reload"
                    style="width: 230px;" />
            </a-form-item>
            <a-form-item name="logLevel" label="日志级别">
                <a-radio-group v-model:value="formData.logLevel" @change="reload">
                    <a-radio value="0">操作日志</a-radio>
                    <a-radio value="1">错误日志</a-radio>
                </a-radio-group>
            </a-form-item>
            <a-form-item>
                <a-button class="blue" htmlType="submit">搜索</a-button>
            </a-form-item>
        </a-form>
        <a-dropdown v-model:open="open" :trigger="['click']" @openChange="openChange">
            <a-button danger class="batch">批量删除</a-button>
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
        <Table ref="TableRef" :attrs="{ expandRowByClick: true }" column="systemLogColumn" :query="logApi.list"
            @expand="loadLog">
            <template #logLevel="row">{{ row.logLevel === '0' ? '操作日志' : '错误提示' }}</template>
            <template #expandedRowRender="{ row }">
                <a-spin v-if="row.loading">
                    <a-descriptions v-if="row.more" :column="2">
                        <a-descriptions-item label="日志编号">{{ row.logId }}</a-descriptions-item>
                        <a-descriptions-item label="操作时间">{{ row.optTime }}</a-descriptions-item>
                        <a-descriptions-item label="操作用户">{{ row.userName }}</a-descriptions-item>
                        <a-descriptions-item label="项目模块">{{ row.optId }}</a-descriptions-item>
                        <a-descriptions-item label="操作信息">
                            {{ row.optContent }}
                            <br /><br />
                            {{ row.newValue }}
                        </a-descriptions-item>
                    </a-descriptions>
                </a-spin>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, onMounted, computed, watch } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { logApi } from '@/api'
import { formatDate } from '@/utils'
import { UserSelect, Table } from '@/components'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const formData = reactive({
    topUnit: userInfo.value.topUnit,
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
        field: { ...params },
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

// watch(() => userInfo.value.topUnit, async () => await reload())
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
</style>
