<template>
    <Form layout="inline" :items="settingItems.reloadVersionItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetVersion @ok="reload" />
            <UploadVersion @ok="reload" />
            <a-popconfirm title="执行Git同步？" @confirm="syncVersion">
                <a-button class="orange" style="margin-left: 5px;">Git同步</a-button>
            </a-popconfirm>
        </template>
    </Form>

    <Table ref="TableRef" column="settingVersionColumn" :query="versionApi.list">
        <template #mergeStatus="row">
            <a-tag v-if="row.mergeStatus === 'B'" color="processing">合并中</a-tag>
            <a-tag v-else-if="row.mergeStatus === 'Y'" color="success">已合并</a-tag>
            <a-tag v-else color="default">待处理</a-tag>
        </template>
        <template #operation="row">
            <a-tooltip title="下载">
                <CloudDownloadOutlined class="blue" @click="download(row)" />
            </a-tooltip>
            <a-popconfirm :title="`导入版本（${row.versionLabel}）？`" @confirm="importDraft(row)">
                <a-tooltip title="导入版本到开发环境">
                    <ImportOutlined class="orange" />
                </a-tooltip>
            </a-popconfirm>
            <a-popconfirm :title="`导入版本（${row.versionLabel}）？`" @confirm="importPublished(row)">
                <a-tooltip title="导入版本到运行环境">
                    <CloudUploadOutlined class="blue" />
                </a-tooltip>
            </a-popconfirm>
            <a-popconfirm :title="`删除（${row.versionLabel}）？`" @confirm="remove(row)">
                <DeleteOutlined class="red" />
            </a-popconfirm>
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { versionApi } from '@/api'
import { Form, Table } from '@/components'
import { settingItems } from '../form_items'
import SetVersion from './operation/setVersion.vue'
import UploadVersion from './operation/uploadVersion.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})

const reload = async () => {
    const { versionLabel, creator, createTime } = params
    await TableRef.value?.reload({
        applicationId: appInfo.value.applicationId,
        creator,
        '(like)versionLabel_lk': versionLabel,
        '(datetime)createTime_gt': createTime?.[0]?.format('YYYY-MM-DD'),
        '(nextday)createTime_lt': createTime?.[1]?.format('YYYY-MM-DD'),
    })
}

const syncVersion = async () => {
    const { code } = await versionApi.sync({ applicationId: appInfo.value.applicationId })
    if (code === 0) {
        message.success('同步成功')
        await reload()
    }
}

const importDraft = async ({ versionId }) => {
    const { code } = await versionApi.importDraft({
        applicationId: appInfo.value.applicationId,
        versionId,
    })
    if (code === 0) {
        message.success('导入开发成功')
    }
}

const importPublished = async ({ versionId }) => {
    const { code } = await versionApi.importPublished({
        applicationId: appInfo.value.applicationId,
        versionId,
    })
    if (code === 0) {
        message.success('导入发布成功')
    }
}

const download = async ({ versionId }) => {
    const { code, data } = await versionApi.downloadPath(versionId)
    if (code === 0 && data) {
        window.open(data)
    }
}

const remove = async ({ versionId }) => {
    const { code } = await versionApi.remove(versionId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

onMounted(reload)
</script>

<style scoped lang="less"></style>
