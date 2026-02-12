<template>
    <Form layout="inline" :items="settingReloadVersionItem({ reload })" :data="params" @finish="reload"
        style="margin-bottom: 10px">
        <template #operation>
            <SetVersion @ok="reload" />
        </template>
    </Form>
    <Table ref="TableRef" column="settingAppVersionColumn" :query="versionApi.list">
        <template #mergeStatus="row">
            <span v-if="row.mergeStatus === 'B'" class="orange">合并中</span>
        </template>
        <template #operation="row">
            <a download :href="versionApi.download(row.versionId)">
                <DownloadOutlined />
            </a>
            <a-popconfirm :title="`删除版本（${row.versionLabel}）？`" @confirm="remove(row)">
                <UnlockOutlined class="red" />
            </a-popconfirm>
        </template>
    </Table>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { versionApi } from '@/api'
import { getCache } from '@/utils'
import { Form, Table } from '@/components'
import { settingReloadVersionItem } from '../form_items'
import SetVersion from './operation/setVersion.vue'

const emits = defineEmits(['ok'])
const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const params = reactive({})
const reload = async () => {
    const { versionLabel, creator, createTime } = params
    //     await TableRef.value.reload({
    //     topUnit: userInfo.topUnit,
    //     applicationId: appInfo.value.applicationId,
    //      creator,
    //     '(like)versionLabel_lk': versionLabel,
    //     '(datetime)createTime_gt': createTime?.[0]?.format('YYYY-MM-DD'),
    //     '(nextday)createTime_lt': createTime?.[1]?.format('YYYY-MM-DD'),
    // })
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
