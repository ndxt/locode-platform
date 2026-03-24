<template>
    <a-drawer v-model:open="visible" :title="appInfo.appName || '帮助文档'" placement="right" :width="1200"
        :closable="false" :maskStyle="{ background: 'transparent' }" :class="{ useDark }">
        <div class="help_wrap">
            <div class="left">
                <div class="tools">
                    <SetHelp buttonText="新建文档" :treeData="treeData" @ok="reloadTree()" />
                    <a-button size="small" @click="reloadTree">刷新</a-button>
                </div>
                <a-spin v-if="loadingTree" class="center" />
                <a-menu v-else-if="menuItems.length" mode="inline" :items="menuItems" :selectedKeys="selectedKeys"
                    :openKeys="openKeys" @select="onSelect" @openChange="onOpenChange" />
                <Empty v-else class="center" />
            </div>
            <div class="right">
                <div class="editor_tools">
                    <span>{{ currentDoc.docTitle || '未选择文档' }}</span>
                    <a-button type="primary" :loading="saving" :disabled="!activeDocId"
                        @click="saveContent">保存内容</a-button>
                </div>
                <a-spin v-if="loadingDoc" class="center" />
                <MdEditor v-else v-model="docFile" class="editor" :previewTheme="'github'" />
            </div>
        </div>
    </a-drawer>
</template>

<script setup>
import { computed, h, ref } from 'vue'
import { message, Popconfirm } from 'ant-design-vue'
import { useStore } from 'vuex'
import { DeleteOutlined } from '@ant-design/icons-vue'
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { helpApi } from '@/api'
import { Empty } from '@/components'
import { buildTree, flatTree } from '@/utils'
import SetHelp from './operation/setHelp.vue'

const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const useDark = computed(() => store.getters.useDark)
const visible = ref(false)
const loadingTree = ref(false)
const loadingDoc = ref(false)
const saving = ref(false)
const treeData = ref([])
const activeDocId = ref('')
const selectedKeys = ref([])
const openKeys = ref([])
const currentDoc = ref({})
const docFile = ref('')
const flatDocs = computed(() => flatTree(treeData.value))

const selectDoc = async (docId = '') => {
    if (!docId) return
    loadingDoc.value = true
    const { code, data } = await helpApi.get(docId)
    if (code === 0) {
        activeDocId.value = docId
        selectedKeys.value = [docId]
        currentDoc.value = data || {}
        docFile.value = data?.docFile || ''
    }
    loadingDoc.value = false
}

const reloadTree = async (preferredDocId = '') => {
    const applicationId = appInfo.value.applicationId
    if (!applicationId) return
    loadingTree.value = true
    const { code, data } = await helpApi.tree(applicationId)
    if (code === 0) {
        const flatList = flatTree(data || [])
        treeData.value = buildTree(flatList, { key: 'docId', parentKey: 'parentDocId' })
        openKeys.value = [...new Set(flatList.map(doc => doc.parentDocId).filter(Boolean))]
        const targetDocId = preferredDocId || activeDocId.value
        const nextDocId = flatList.find(doc => doc.docId === targetDocId)?.docId || flatList[0]?.docId || ''
        if (nextDocId) {
            await selectDoc(nextDocId)
        } else {
            activeDocId.value = ''
            selectedKeys.value = []
            currentDoc.value = {}
            docFile.value = ''
        }
    }
    loadingTree.value = false
}

const removeDoc = async row => {
    if (!row?.docId) return
    const { code } = await helpApi.remove(row.docId)
    if (code === 0) {
        message.success('删除成功')
        await reloadTree()
    }
}

const onSelect = ({ key }) => {
    if (key) selectDoc(String(key))
}

const onOpenChange = keys => {
    openKeys.value = keys || []
}

const saveContent = async () => {
    if (!activeDocId.value) return
    saving.value = true
    const { code } = await helpApi.setContent({
        docId: activeDocId.value,
        docFile: docFile.value || '',
    })
    if (code === 0) {
        message.success('保存成功')
    }
    saving.value = false
}

const menuItems = computed(() => {
    const nodes = flatDocs.value.map(doc => ({
        key: doc.docId,
        parentKey: doc.parentDocId || '',
        label: h('div', { class: 'doc_menu_node' }, [
            h('label', doc.docTitle || '未命名文档'),
            h(SetHelp, {
                row: doc,
                treeData: treeData.value,
                onOk: () => reloadTree(doc.docId),
            }),
            h(Popconfirm, {
                title: `删除（${doc.docTitle || '该文档'}）？`,
                placement: 'right',
                onClick: e => e.stopPropagation(),
                onConfirm: () => removeDoc(doc),
            }, {
                default: () => h(DeleteOutlined, { class: 'red' }),
            }),
        ]),
    }))
    return buildTree(nodes, { key: 'key', parentKey: 'parentKey' })
})

const open = async () => {
    visible.value = true
    await reloadTree()
}

defineExpose({
    open,
})
</script>

<style scoped lang="less">
.help_wrap {
    display: flex;
    flex: 1;
    min-height: 0;
    overflow: hidden;
    gap: 10px;

    .left {
        width: 360px;
        display: flex;
        flex-direction: column;
        overflow: hidden;
        border-right: 1px solid #f0f0f0;
        padding-right: 10px;

        .tools {
            display: flex;
            gap: 8px;
            margin-bottom: 10px;
        }
    }

    .right {
        flex: 1;
        display: flex;
        flex-direction: column;
        overflow: hidden;

        .editor_tools {
            display: flex;
            justify-content: space-between;
            align-items: center;
            margin-bottom: 10px;
        }

        .editor {
            flex: 1;
            min-height: 0;
        }
    }
}

:deep(.ant-menu) {
    border: none;
    overflow: auto;
    flex: 1;
}

:deep(.doc_menu_node) {
    display: flex;
    align-items: center;

    label {
        flex: auto;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
        cursor: pointer;
    }

    .anticon {
        font-size: 18px;
        margin-left: 6px;
    }
}

.useDark {
    .help_wrap .left {
        border-right-color: #2e2e2e;
    }
}

:deep(.ant-drawer-body) {
    display: flex;
    overflow: hidden;
}
</style>
