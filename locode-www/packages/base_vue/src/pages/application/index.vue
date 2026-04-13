<template>
    <div class="panel">
        <Form layout="inline" :items="reloadApplicationItem" :data="params" @finish="reload"
            style="margin-bottom: 10px">
            <template #operation>
                <SetApp v-if="isSA" @ok="reload" />
            </template>
        </Form>
        <Table ref="TableRef" column="applicationColumn" :query="appApi.list">
            <template #logoFileId="row">
                <a-image :preview="false" :src="fileApi.preview(row.logoFileId)"
                    :fallback="getImgUrl('centit_icon.png')" />
            </template>
            <template #appName="row">
                <a-tooltip title="运行" placement="left">
                    <div class="to" @click="preview(row)">{{ row.appName }}</div>
                </a-tooltip>
            </template>
            <template #operation="row">
                <a-tooltip title="开发">
                    <CodeOutlined class="orange" @click="dev(row)" />
                </a-tooltip>
                <a-tooltip title="进入IDE">
                    <DesktopOutlined class="green" @click="toIde(row)" />
                </a-tooltip>
                <template v-if="isSA">
                    <SetDispense :app="row" @ok="reload" />
                    <a-tooltip title="数据编排">
                        <ApartmentOutlined class="blue" @click="toLf(row)" />
                    </a-tooltip>
                    <!-- <SetApp :row="row" @ok="reload" /> -->
                    <a-popconfirm :title="`删除应用（${row.appName}）？`" @confirm="remove(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, nextTick, watch } from 'vue'
import { useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi, fileApi } from '@/api'
import { getCache, getImgUrl } from '@/utils'
import { Form, Table } from '@/components'
import { reloadApplicationItem } from './form_items'
import SetApp from './operation/setApp.vue'
import SetDispense from './operation/setDispense.vue'

const TableRef = ref(null)
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({})
const reload = async () => {
    await nextTick()
    params.topUnit = userInfo.value.topUnit
    await TableRef.value.reload(params)
}
const preview = ({ applicationId }) => window.open(appApi.preview(applicationId))
const dev = async row => {
    const { applicationId } = row
    const resolve = router.resolve({
        name: 'design',
        params: { applicationId },
    })
    window.open(resolve.href, '_blank')
}
const toIde = row => {
    const applicationId = row?.applicationId
    const topUnit = row?.topUnit || userInfo.value?.topUnit
    const token = getCache('accessToken')
    if (!applicationId) {
        message.warning('应用ID不存在，无法进入IDE')
        return
    }
    if (!topUnit || !token) {
        message.warning('当前登录信息不完整，请重新登录后重试')
        return
    }
    const url = new URL('/locode/shenbi', window.location.origin)
    url.searchParams.set('id', applicationId)
    url.searchParams.set('unit', topUnit)
    url.searchParams.set('token', token)
    window.open(url.toString(), '_blank')
}
const toLf = ({ applicationId }) => {
    const resolve = router.resolve({
        name: 'logicFlow',
        params: { applicationId },
    })
    window.open(resolve.href, '_blank')
}
const remove = async ({ applicationId }) => {
    const { code } = await appApi.remove(applicationId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

watch(
    () => userInfo.value.topUnit,
    async () => await reload(),
    { immediate: true },
)
</script>

<style scoped lang="less">
.panel {
    width: 1000px;
    margin: 0 auto;
    padding: 10px;
    flex: auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    :deep(.ant-table) {
        img {
            max-height: 30px;
        }
    }
}
</style>
