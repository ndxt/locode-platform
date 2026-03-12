<template>
  <a-float-button tooltip="信息" @click="openDrawer">
    <template #icon>
      <AlignLeftOutlined class="blue" />
    </template>
  </a-float-button>
  <a-drawer v-model:open="visible" placement="right" :width="560" :closable="false">
    <template #title>
      <div class="title_row">
        <div>{{ appInfo.appName || '应用信息' }}</div>
        <a-image class="title_logo" :preview="false"
          :src="appInfo.logoFileId ? fileApi.preview(appInfo.logoFileId) : ''"
          :fallback="getImgUrl('centit_icon.png')" />
      </div>
    </template>
    <div class="member_header">
      <span>项目组成员</span>
      <div class="header_actions">
        <SetMember :appInfo="appInfo" :disabledOption="memberCodes" @ok="reloadMembers" />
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
    <div v-if="members.length" class="member_grid">
      <div v-for="v in members" :key="v.userCode" class="member_item">
        <a-avatar class="avatar" :style="{ backgroundColor: v.userCode === appInfo.creator ? '#884898' : '#7e96c6' }">
          {{ (v.userName || '?').slice(0, 1) }}
        </a-avatar>
        <div class="meta">
          <div class="name">{{ v.userName || v.loginName || v.userCode }}</div>
          <div class="role">{{ v.userCode === appInfo.creator ? '组长' : '组员' }}</div>
        </div>
      </div>
    </div>
    <Empty v-else class="center" />
  </a-drawer>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { appApi, fileApi, groupApi } from '@/api'
import { Empty } from '@/components'
import { getCache, getImgUrl } from '@/utils'
import SetMember from './operation/setMember.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo || {})
const visible = ref(false)
const members = ref([])
const memberCodes = computed(() => members.value.map(v => v.userCode))
const reloadMembers = async () => {
  members.value = []
  if (!appInfo.value.applicationId) return
  const { code, data: { objList } = {} } = await groupApi.list({
    topUnit: userInfo.topUnit,
    groupId: appInfo.value.applicationId,
    pageSize: -1,
  })
  if (code === 0) {
    members.value = objList || []
  }
}
const openDrawer = () => {
  visible.value = true
  reloadMembers()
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
</script>

<style scoped lang="less">
.title_row {
  display: flex;
  align-items: center;
  gap: 14px;
}

.title_logo {
  :deep(img) {
    max-height: 40px;
    max-width: 120px;
  }
}

.info_panel {
  padding-top: 8px;
}

.member_header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 14px;
  color: #5d6472;
}

.header_actions {
  display: flex;
  align-items: center;
  gap: 10px;
}

.header_actions :deep(.anticon) {
  font-size: 20px;
  cursor: pointer;
}

.member_grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 16px 8px;
}

.member_item {
  display: flex;
  align-items: center;
  gap: 10px;
}

.avatar {
  flex: 0 0 auto;
}

.name {
  font-size: 24px;
  color: #111827;
}

.role {
  font-size: 20px;
  color: #8992a3;
}
</style>
