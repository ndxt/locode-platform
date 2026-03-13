<template>
  <a-drawer v-model:open="visible" placement="right" :width="500" :closable="false"
    :maskStyle="{ background: 'transparent' }">
    <template #title>
      <div class="title">
        <div>{{ appInfo.appName || '应用信息' }}</div>
        <a-image :preview="false" :src="appInfo.logoFileId ? fileApi.preview(appInfo.logoFileId) : ''"
          :fallback="getImgUrl('centit_icon.png')" />
      </div>
    </template>
    <div class="operate">
      <div>
        <SetMember :appInfo="appInfo" :disabledOption="memberCodes" @ok="reload" />
        <a-tooltip title="运行">
          <PlayCircleOutlined class="green" @click="preview" />
        </a-tooltip>
        <a-tooltip title="设置">
          <SettingOutlined class="orange" @click="toSetting" />
        </a-tooltip>
        <a-tooltip title="帮助">
          <QuestionCircleOutlined class="gray" @click="doc" />
        </a-tooltip>
      </div>
    </div>
    <a-spin v-if="loading" class="center" />
    <template v-else>
      <ul v-if="members.length > 0" >
        <li v-for="(v, i) in members" :key="i">
          <a-avatar class="avatar" :style="{ backgroundColor: v.userCode === appInfo.creator ? '#884898' : '#7e96c6' }">
            {{ (v.userName || '?').slice(0, 1) }}
          </a-avatar>
          <div>
            <span>{{ v.userName || v.creator }}</span>
            <span class="gray">{{ v.workGroupParameter.roleCode }}</span>
          </div>
          <!-- <template v-if="leader"> -->
          <!-- <TransferAppAdminOperation v-if="v.workGroupParameter.roleCode === '组长'" :osInfo="appInfo.osInfo"
              :nowUserCode="v.workGroupParameter.userCode" @ok="reload" /> -->
          <!-- <a-popconfirm v-else :title="`删除（${v.userName || v.creator}）？`" @confirm="remove(row)">
              <DeleteOutlined class="red" />
            </a-popconfirm> -->
          <!-- </template> -->
        </li>
      </ul>
      <Empty v-else class="center" />
    </template>
  </a-drawer>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { appApi, fileApi, groupApi } from '@/api'
import { getCache, getImgUrl } from '@/utils'
import { Empty } from '@/components'
import SetMember from './operation/setMember.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const visible = ref(false)
const loading = ref(false)
const members = ref([])
const memberCodes = computed(() => members.value.map(v => v.userCode))
const open = () => {
  visible.value = true
  reload()
}
const reload = async () => {
  loading.value = true
  members.value = []
  const { code, data: { objList } = {} } = await groupApi.list({
    topUnit: userInfo.topUnit,
    groupId: appInfo.value.applicationId,
    pageSize: -1,
  })
  if (code === 0) {
    members.value = objList || []
  }
  loading.value = false
}
const preview = () => window.open(appApi.preview(appInfo.value.applicationId))
const toSetting = () => {
  const { applicationId } = appInfo.value
  if (!applicationId) return
  router.push({
    name: 'setting',
    params: { applicationId },
  })
}
const doc = () => {
  window.open(`/locode/doc/#/PageKnowedgeBase/${route.params.appId}/${appInfo.value?.currentMenu?.docId || ''}`)
}

defineExpose({
  open,
})
</script>

<style scoped lang="less">
.title {
  display: flex;
  align-items: center;

  :deep(.ant-image) {
    max-height: 40px;
    margin-left: 10px;
  }
}

.operate {
  display: flex;
  justify-content: space-between;
  align-items: center;

  &:before {
    content: '项目组成员';
  }

  .anticon {
    margin: 0 5px;
    font-size: 20px;
    cursor: pointer;
  }
}

ul {
  display: flex;
  flex-wrap: wrap;
  align-content: flex-start;
  margin-top: 10px;

  li {
    width: 130px;
    display: flex;
    align-items: center;
    margin: 10px;
    position: relative;
    cursor: pointer;
    border: 1px solid transparent;
    border-radius: 5px;

    &:hover {
      border-color: #1890ff;

      .red {
        display: block;
      }
    }

    div {
      margin-left: 10px;
      display: flex;
      flex-direction: column;
      flex: auto;
    }
  }
}
</style>
