<template>
    <div class="panel_div">
        <a-calendar v-model:value="value" @panelChange="reload">
            <template #dateFullCellRender="{ current }">
                <a-dropdown :trigger="['contextmenu']">
                    <div class="item">
                        <b>{{ current.month() + 1 }}</b>
                        <div class="bg">
                            <a-badge size="small" :status="getDay(current).status" :text="getDay(current).dayType" />
                            <span>{{ current.date() }}</span>
                        </div>
                        <div v-if="getData(current)" class="text">{{ getData(current).workDayDesc }}</div>
                    </div>
                    <template #overlay>
                        <a-menu v-if="isSA" :items="items(current)" />
                    </template>
                </a-dropdown>
            </template>
        </a-calendar>
        <a-descriptions bordered size="small">
            <a-descriptions-item label="日期" span="3">{{ value?.format('YYYY-MM-DD') }}</a-descriptions-item>
            <a-descriptions-item label="类型" span="3">
                {{options.find(f => f.value === valueInfo?.dayType)?.label}}
            </a-descriptions-item>
            <a-descriptions-item label="描述" span="3">{{ valueInfo?.workDayDesc }}</a-descriptions-item>
        </a-descriptions>
    </div>
</template>

<script setup>
import { h, ref, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import dayjs from 'dayjs'
import { calendarApi } from '@/api'
import { getCache } from '@/utils'
import SetFlag from './operation/setFlag.vue'

const store = useStore()
const userInfo = getCache('userInfo')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const dateData = ref([])
const value = ref(dayjs())
const valueInfo = computed(() => {
    if (!dateData.value.length) return
    return dateData.value.find(f => f.workDay === value.value.format('YYYYMMDD'))
})
const options = [
    { value: 'C', label: '正常上班' },
    { value: 'D', label: '正常休息' },
    { value: 'B', label: '周末调班' },
    { value: 'A', label: '工作日放假' },
]
const items = current => {
    if (getData(current)) {
        return [{
            key: 1,
            label: h('span', {
                style: { padding: '5px 10px' },
                onClick: () => remove(current),
            }, '删除标记'),
        }]
    } else {
        return [{
            key: 1,
            label: h(SetFlag, { current, options, onOk: reload }),
        }]
    }
}
const getDay = current => {
    if ([6, 0].includes(current.day())) {
        return {
            status: 'success',
            dayType: '休',
        }
    } else {
        return {
            status: 'warning',
            dayType: '班',
        }
    }
}
const reload = async () => {
    await nextTick()
    dateData.value = []
    const { code, data } = await calendarApi.get({
        topUnit: userInfo.topUnit,
        sCurDate: value.value.format('YYYY-MM'),
    })
    if (code === 0) {
        dateData.value = data
    }
}
const getData = current => {
    if (!dateData.value.length || !current) return
    return dateData.value.find(f => f.workDay === current.format('YYYYMMDD'))
}
const remove = async current => {
    if (!current) return
    const { topUnit } = getData(current)
    const { code } = await calendarApi.remove(topUnit, current.format('YYYY-MM-DD'))
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
</script>

<style scoped lang="less">
.ant-picker-calendar {
    flex: 2;
    display: flex;
    flex-direction: column;
    border-radius: 10px;
    overflow: hidden;
    padding-right: 10px;

    :deep(.ant-picker-panel),
    :deep(.ant-picker-date-panel),
    :deep(.ant-picker-body) {
        display: flex;
        flex: auto;
    }

    :deep(.ant-picker-cell-in-view) .bg * {
        font-weight: bold;
    }

    :deep(table) {
        display: flex;
        flex-direction: column;

        tbody {
            display: flex;
            flex-direction: column;
            flex: auto;
        }

        tr {
            display: flex;
            flex: 1;
            overflow: hidden;

            th,
            td {
                border: 1px solid #f0f0f0;
                flex: 1;
                overflow: hidden;
            }

            .ant-picker-cell-selected {
                border: 1px solid #1677ff !important;
                border-radius: 5px;

                * {
                    color: #1677ff;
                }
            }
        }
    }

    .item {
        position: relative;
        height: 100%;
        display: flex;
        flex-direction: column;
        justify-content: space-between;

        &:hover {
            background: #eee;
        }

        b {
            position: absolute;
            top: 0;
            left: 0;
            right: 0;
            bottom: 0;
            display: flex;
            justify-content: center;
            align-items: center;
            font-style: italic;
            font-size: 4em;
            opacity: 0.03;
            color: #000000;
        }

        .bg {
            margin-right: 5px;

            .ant-badge {
                margin-right: 10px;
            }
        }

        .text {
            color: #000;
            padding: 0 5px;
            background: #00bc6a33;
            text-align: left;
            border-radius: 5px;
            margin: 1px;
            overflow: hidden;
        }
    }
}

.useDark {
    .ant-picker-calendar :deep(table) {

        th,
        td {
            border-color: #ffffff14;
        }
    }

    .item {
        &:hover {
            background: #ffffff14;
        }

        b {
            color: #fff;
            opacity: 0.05;
        }

        .text {
            color: #fff;
        }
    }
}

:deep(.ant-dropdown-menu-item) {
    padding: 0 !important;
}

.ant-descriptions {
    flex: 1;
    margin-left: 10px;

    :deep(.ant-descriptions-item-label) {
        width: 60px;
        display: table-cell !important;
    }
}
</style>