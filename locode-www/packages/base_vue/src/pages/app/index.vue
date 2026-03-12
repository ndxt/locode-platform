<template>
    <div class="panel">
        <a-menu :items="items" v-model:selectedKeys="selected" mode="inline" @select="select" />
        <router-view></router-view>
        <Toolbar />
    </div>
</template>

<script setup>
import { h, ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { getCache } from '@/utils'
import { ExperimentOutlined, CodeOutlined, SettingOutlined, RestOutlined } from '@ant-design/icons-vue'
import Toolbar from './toolbar/index.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = getCache('userInfo')
const isSystem = computed(() => store.state.isSystem)
const isAdmin = computed(() => store.state.isAdmin)
const isSA = computed(() => isSystem.value || isAdmin.value)
const selected = ref([route.name || 'unit'])
const items = computed(() => [
    { key: 'design', icon: () => h(ExperimentOutlined), label: '应用设计' },
    { key: 'develop', icon: () => h(CodeOutlined), label: '应用开发' },
    { key: 'setting', icon: () => h(SettingOutlined), label: '应用设置' },
    { key: 'recycle', icon: () => h(RestOutlined), label: '回收站' },
])
const select = ({ key }) => {
    router.push({
        name: key,
        params: { applicationId: route.params.applicationId },
    })
}
watch(() => route.name, name => {
    if (name) {
        selected.value = [name]
    }
}, { immediate: true })

// watch(() => userInfo.topUnit,
//     () => {
//         if (!isSystem.value && (route.path.includes('tenant'))) {
//             message.error('您暂无权限查看此页面')
//             selected.value = ['unit']
//             select({ key: 'unit' })
//         }
//     },
//     { immediate: true },
// )
</script>

<style scoped lang="less">
.panel {
    display: flex;
    flex: auto;
    overflow: hidden;

    .ant-menu {
        flex: none;
        width: 300px;
        overflow: hidden auto;

        :deep(.anticon) {
            font-size: 18px;
        }
    }

    :deep(.panel_div) {
        padding: 20px;
        display: flex;
        flex: auto;
        overflow: hidden;
    }
}
</style>
