<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active" @change="change">
            <a-tab-pane v-for="v in tabs" :key="v.key" :tab="v.title" />
        </a-tabs>
        <component :is="Widget" />
    </div>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { getCache, setCache } from '@/utils'
import Page from './page.vue'
import Dde from './dde.vue'
import Flow from './flow.vue'

const tabs = [
    { key: 'page', title: '页面', widget: Page },
    { key: 'dde', title: '接口', widget: Dde },
    { key: 'flow', title: '流程', widget: Flow },
    // { key: 'data', title: '数据', widget: Data },
]
const active = ref('page')
const Widget = computed(() => tabs.find(f => f.key === active.value)?.widget)
const change = () => {
    setCache('appState', {
        modeTab: active.value,
    })
}

onMounted(() => {
    const { modeTab = 'page' } = getCache('appState') || {}
    active.value = modeTab
})
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
