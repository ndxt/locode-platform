<template>
    <div class="panel_div">
        <a-tabs v-model:activeKey="active">
            <a-tab-pane v-for="v in tabs" :key="v.key" :tab="v.title" />
        </a-tabs>
        <component :is="Widget" />
    </div>
</template>

<script setup>
import { ref, computed } from 'vue'
import Page from './page.vue'
import Dde from './dde.vue'
import Flow from './flow.vue'

const Widget = computed(() => tabs.find(f => f.key === active.value)?.widget)
const active = ref('page')
const tabs = [
    { key: 'page', title: '页面', widget: Page },
    { key: 'dde', title: '接口', widget: Dde },
    { key: 'flow', title: '流程', widget: Flow },
    // { key: 'data', title: '数据', widget: Data },
    // { key: 'doc', title: '文档', widget: Doc },
]
</script>

<style scoped lang="less">
.panel_div {
    flex-direction: column;
}
</style>
