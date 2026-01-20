<template>
    <div class="panel">
        <a-form :model="params" layout="inline" @finish="reload" style="margin-bottom: 10px">
            <a-form-item label="名称" name="appName">
                <a-input v-model:value="params.appName" allowClear />
            </a-form-item>
            <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
            <SetApp v-if="isSA" @ok="reload" />
        </a-form>
        <Table ref="TableRef" column="applicationColumn" :query="appApi.list">
            <template #logoFileId="row">
                <a-image :preview="false" :src="fileApi.preview(row.logoFileId)"
                    :fallback="getImgUrl('centit_icon.png')" />
            </template>
            <template #appName="row">
                <a-tooltip title="开发与运行" placement="left">
                    <div class="blue to" @click.exact="console.log('开发')" @click.ctrl="console.log('运行')">{{ row.appName
                        }}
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
import { getImgUrl } from '@/utils'
import { Table } from '@/components'
import SetApp from './operation/setApp.vue'

const TableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const params = reactive({
    topUnit: userInfo.value.topUnit,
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

        .to {
            cursor: pointer;
            border-bottom: 1px solid #ffffff00;
            overflow: hidden;
            text-overflow: ellipsis;

            &:hover {
                border-bottom-color: initial;
            }
        }
    }
}
</style>
