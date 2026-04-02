<template>
    <div class="panel">
        <a-menu :items="items" v-model:selectedKeys="selected" v-model:openKeys="openKey" mode="inline"
            :inlineIndent="10" @select="select" />
        <router-view></router-view>
        <Toolbar />
    </div>
</template>

<script setup>
import { h, ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message, Image, Popconfirm } from 'ant-design-vue'
import * as Icons from '@ant-design/icons-vue'
import { moduleApi, fileApi } from '@/api'
import { getImgUrl, buildTree } from '@/utils'
import Toolbar from './toolbar/index.vue'
import SetModule from './develop/operation/setModule.vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const isSystem = computed(() => store.state.isSystem)
const isAdmin = computed(() => store.state.isAdmin)
const isSA = computed(() => isSystem.value || isAdmin.value)
const appInfo = computed(() => store.state.appInfo)
const modules = ref([])
const selected = ref([route.name])
const openKey = ref(['develop'])
const selectRoute = key => {
    selected.value = [key]
    router.push({ name: key })
}
const selectDevelopModule = moduleId => {
    selected.value = [moduleId]
    router.push({
        name: 'develop',
        query: { moduleId },
    })
}
const selectParent = (key, e) => {
    e?.stopPropagation?.()
    if (key === 'develop') {
        selectRoute('develop')
        return
    }
    selectDevelopModule(key)
}
const items = computed(() => [
    { key: 'design', icon: h(Icons.ExperimentOutlined), label: '应用设计' },
    {
        key: 'develop',
        onTitleClick: ({ domEvent }) => selectParent('develop', domEvent),
        icon: h(Image, {
            preview: false,
            src: fileApi.preview(appInfo.value.logoFileId),
            fallback: getImgUrl('centit_icon.png'),
        }),
        label: h('div', { class: 'develop_module', onClick: e => selectParent('develop', e) }, [
            h('label', appInfo.value.appName || '应用开发'),
            h(SetModule, {
                row: { preModuleId: route.params.applicationId },
                onOk: () => reload(),
            }),
        ]),
        children: modules.value,
    },
    { key: 'setting', icon: h(Icons.SettingOutlined), label: '应用设置' },
    { key: 'recycle', icon: h(Icons.RestOutlined), label: '回收站' },
])
const reload = async () => {
    const { code, data } = await moduleApi.list(route.params.applicationId)
    if (code === 0) {
        modules.value = renderNode(data)
        if (route.name === 'develop') {
            selected.value = [route.query.moduleId || modules.value[0].key || 'develop']
        }
    }
}
const renderNode = (nodes = []) => {
    nodes = nodes.reduce((array, item) => {
        if (['A', 'C'].includes(item.moduleType)) {
            array.unshift(item)
        } else {
            array.push(item)
        }
        return array
    }, [])
    const parentNodeIds = new Set(nodes.map(item => item.preModuleId).filter(Boolean))
    return buildTree(nodes, {
        key: 'moduleId',
        parentKey: 'preModuleId',
        cb: node => {
            const { iconUri, moduleId, moduleName, moduleType } = node || {}
            const isLeafNode = !parentNodeIds.has(moduleId)
            node.key = moduleId
            if (!isLeafNode) {
                node.onTitleClick = ({ domEvent }) => selectParent(moduleId, domEvent)
            }
            switch (moduleType) {
                case 'A':
                case 'C':
                    node.icon = h(Icons[moduleType === 'A' ? 'SendOutlined' : 'InstagramOutlined'], { style: { color: '#e89a3c' } })
                    node.label = h('div', { class: 'develop_module orange' }, h('label', moduleName))
                    break
                default:
                    node.icon = iconUri ? h(Icons[iconUri]) : null
                    node.label = h('div', { class: 'develop_module sub_mod' }, [
                        h('label', moduleName),
                        h(SetModule, { row: node, onOk: () => reload() }),
                        ...(isLeafNode ? [h(Popconfirm, {
                            title: `删除（${moduleName}）？`,
                            placement: 'right',
                            onClick: e => e.stopPropagation(),
                            onConfirm: () => remove(node)
                        }, {
                            default: () => h(Icons.DeleteOutlined, { class: 'red' }),
                        })] : []),
                    ])
            }
        },
    })
}
const select = ({ key }) => {
    if (['design', 'develop', 'setting', 'recycle'].includes(key)) {
        selectRoute(key)
        return
    }
    selectDevelopModule(key)
}
const remove = async ({ moduleId }) => {
    const { code } = await moduleApi.remove(moduleId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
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

        :deep(.ant-image) {
            display: flex;
            max-width: 20px;
            max-height: 20px;
            margin-right: 10px;
        }

        :deep(.anticon) {
            font-size: 18px;
        }
    }

    :deep(.develop_module) {
        display: flex;

        label {
            flex: auto;
            overflow: hidden;
            text-overflow: ellipsis;
            white-space: nowrap;
            cursor: pointer;
        }

        .anticon {
            font-size: 20px;
        }

        &.sub_mod {
            .anticon {
                display: none;
            }

            &:hover .anticon {
                display: inline-flex;
            }
        }
    }

    :deep(.panel_div) {
        padding: 10px;
        display: flex;
        flex: auto;
        overflow: hidden;
    }
}
</style>
