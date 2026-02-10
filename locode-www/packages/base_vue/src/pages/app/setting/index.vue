<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active" size="small">
            <a-tab-pane v-for="v in tabs" :key="v.key" :tab="v.title" />
        </a-tabs>
        <component :is="Widget" @ok="dispense" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { appApi } from '@/api'
import { getCache } from '@/utils'
import Info from './info.vue'
import Database from './database.vue'
import Dict from './dict.vue'
import Rule from './rule.vue'
import Role from './role.vue'
import I18n from './i18n.vue'
import Version from './version.vue'

const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const Widget = computed(() => tabs.find(f => f.key === active.value)?.widget || Info)
const active = ref('Database')
const tabs = [
    { key: 'Info', title: '基本信息', widget: Info },
    { key: 'Database', title: '资源配置', widget: Database },
    { key: 'Dict', title: '字典配置', widget: Dict },
    { key: 'Rule', title: '规则配置', widget: Rule },
    { key: 'Role', title: '角色配置', widget: Role },
    { key: 'I18n', title: '国际化', widget: I18n },
    { key: 'Version', title: '版本控制', widget: Version },
]
const dispense = async ({ resourceId, resourceType, reload = () => null }) => {
    if (!resourceId) return
    const { code } = appApi.addDispense({
        // topUnit: userInfo.topUnit,
        applicationId: appInfo.value.applicationId,
        resourceId,
        resourceType,
    })
    if (code === 0) {
        message.success('引入成功')
        reload()
    }
}
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
