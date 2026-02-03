<template>
    <div class="panel">
        <UserSelect  v-model:value="userss"  :groupId="userInfo.topUnit"/>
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
                <a-tooltip title="开发与运行" placement="left">
                    <div class="blue to" @click.exact="console.log('开发')" @click.ctrl="console.log('运行')">{{
                        row.appName }}
                    </div>
                </a-tooltip>
            </template>
            <template #operation="row">
                <a-tooltip title="运行" placement="left">
                    <PlayCircleOutlined class="green" @click="preview(row)" />
                </a-tooltip>
                <!-- <SetAppDispenseOperation v-if="isSA" :osInfo="row" :nowUserCode="row.userCode" @ok="reload" /> -->
            </template>
        </Table>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi, fileApi } from '@/api'
import { getCache, getImgUrl } from '@/utils'
import { Form, Table, UserSelect } from '@/components'
import { reloadApplicationItem } from './form_items'
import SetApp from './operation/setApp.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = getCache('userInfo')
const userss = ref('')
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({
    topUnit: userInfo.topUnit,
})
const reload = async () => {
    await TableRef.value.reload(params)
}
const preview = ({ applicationId }) => window.open(`/locode/page/#/apps/${applicationId}`)

onMounted(reload)
</script>

<style scoped lang="less">
.panel {
    width: 1000px;
    margin: 0 auto;
    padding: 20px;
    flex: auto;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    :deep(.ant-table) {
        img {
            max-height: 40px;
        }
    }
}
</style>
