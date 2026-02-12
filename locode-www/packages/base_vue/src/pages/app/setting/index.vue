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
import Version from './version.vue'
// import I18n from './i18n.vue'

const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const Widget = computed(() => tabs.find(f => f.key === active.value)?.widget || Info)
const active = ref('info')
const tabs = [
    { key: 'info', title: '基本信息', widget: Info },
    { key: 'database', title: '资源配置', widget: Database },
    { key: 'dict', title: '字典配置', widget: Dict },
    { key: 'rule', title: '规则配置', widget: Rule },
    { key: 'role', title: '角色配置', widget: Role },
    { key: 'version', title: '版本控制', widget: Version },
    // { key: 'i18n', title: '国际化', widget: I18n },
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
