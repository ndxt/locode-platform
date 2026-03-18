<template>
    <div class="panel">
        <a-menu :items="items" v-model:selectedKeys="selected" v-model:openKeys="openKey" mode="inline"
            @select="select" />
        <router-view></router-view>
        <Toolbar />
    </div>
</template>

<script setup>
import { h, ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { moduleApi } from '@/api'
import { getCache } from '@/utils'
import { ExperimentOutlined, CodeOutlined, SettingOutlined, RestOutlined } from '@ant-design/icons-vue'
import Toolbar from './toolbar/index.vue'
import SetModule from './develop/operation/setModule.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = getCache('userInfo')
const isSystem = computed(() => store.state.isSystem)
const isAdmin = computed(() => store.state.isAdmin)
const isSA = computed(() => isSystem.value || isAdmin.value)
const modules = ref([])
const selected = ref([route.name || 'design'])
const openKey = ref(['develop'])
const items = computed(() => [
    { key: 'design', icon: () => h(ExperimentOutlined), label: '应用设计' },
    {
        key: 'develop',
        icon: () => h(CodeOutlined),
        label: h('div', { class: 'develop_module' }, [
            h('span', '应用开发'),
            h(SetModule, {
                row: { preModuleId: route.params.applicationId },
                onOk: () => reload(),
            }),
        ]),
        children: modules.value,
    },
    { key: 'setting', icon: () => h(SettingOutlined), label: '应用设置' },
    { key: 'recycle', icon: () => h(RestOutlined), label: '回收站' },
])
const reload = async () => {
    const { code, data } = await moduleApi.list(route.params.applicationId)
    if (code === 0) {
        modules.value = renderNode(data)
        selected.value = [modules.value[0].key || 'develop']
    }
}
const renderNode = (nodes = []) => {
    return nodes.map(m => {
        const { iconUri, moduleId, moduleName, children } = m || {}
        const result = {
            icon: iconUri ? h(iconUri) : null,
            key: moduleId,
            label: h('div', moduleName),
            properties: m,
        }
        if (children && children.length) {
            result.children = renderNode(children)
        }
        return result
    })
}
const select = ({ keyPath }) => {
    if (keyPath.length === 1) {
        router.push({
            name: keyPath[0],
        })
    } else {
        const moduleId = keyPath[keyPath.length - 1]
        selected.value = [moduleId]
        router.push({
            name: 'develop',
            query: { moduleId },
        })
    }
}

onMounted(reload)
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

    .develop_module {
        display: flex;

        span {
            flex: auto;
        }

        :deep(.anticon) {
            font-size: 20px;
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
