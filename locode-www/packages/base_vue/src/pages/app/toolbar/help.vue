<template>
    <a-drawer v-model:open="visible" :title="appInfo.appName || '帮助文档'" placement="right" :width="1200"
        :closable="false" :maskStyle="{ background: 'transparent' }" :bodyStyle="{ flexDirection: 'row' }">
        <div class="left">
            <div class="operate">
                <a-input v-model:value="menu.params" allowClear placeholder="请输入标题或ID" />
                <SetHelp :parent="menu.selected" :treeData="menu.data" @ok="reload" />
                <a-button type="primary" :loading="saving" @click="save">保存</a-button>
            </div>
            <a-spin v-if="menu.loading" class="center" />
            <template v-else>
                <a-tree v-if="tree.length" blockNode autoExpandParent :treeData="tree"
                    :selectedKeys="[menu.selected?.docId]" v-model:expandedKeys="menu.expandKeys"
                    :fieldNames="{ key: 'docId', title: 'docTitle' }" @select="(key, { node }) => select(node)">
                    <template #title="row">
                        <span style="flex: auto;">{{ row.docTitle }}</span>
                        <SetHelp :row="row" :treeData="menu.data" @ok="reload" />
                        <a-popconfirm :title="`删除（${row.docTitle}）？`" placement="right" @confirm="remove(row)">
                            <DeleteOutlined v-if="!row.children || !row.children.length" class="red" @click.stop />
                        </a-popconfirm>
                    </template>
                </a-tree>
                <Empty v-else class="center" />
            </template>
        </div>
        <div class="right">
            <a-spin v-if="loadingDoc" class="center" />
            <MdEditor v-else v-model="docFile" class="editor" :theme="useDark ? 'dark' : 'light'"
                :previewTheme="'github'" />
        </div>
    </a-drawer>
</template>

<script setup>
import { ref, reactive, computed } from 'vue'
import { message } from 'ant-design-vue'
import { useStore } from 'vuex'
import { MdEditor } from 'md-editor-v3'
import 'md-editor-v3/lib/style.css'
import { helpApi } from '@/api'
import { getCache, searchTree, buildTree } from '@/utils'
import { Empty } from '@/components'
import SetHelp from './operation/setHelp.vue'

const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const useDark = computed(() => store.getters.useDark)
const visible = ref(false)
const saving = ref(false)
const menu = reactive({
    loading: false,
    params: '',
    data: [],
    selected: {},
    expandKeys: [],
})
const tree = computed(() => searchTree(menu.data, menu.params, { keys: ['docTitle', 'docId'] }))
const loadingDoc = ref(false)
const docFile = ref('')
const reload = async () => {
    menu.loading = true
    menu.data = []
    menu.selected = {}
    menu.expandKeys = []
    const { code, data } = await helpApi.tree(appInfo.value.applicationId)
    if (code === 0 && data && data.length) {
        menu.data = buildTree(data, {
            key: 'docId',
            parentKey: 'parentDocId',
        })
        select(menu.data[0])
        menu.expandKeys = [menu.data[0].docId]
    }
    menu.loading = false
}
const select = async ({ docId }) => {
    loadingDoc.value = true
    const { code, data } = await helpApi.get(docId)
    if (code === 0 && data) {
        menu.selected = data
        docFile.value = data?.docFile || ''
    }
    loadingDoc.value = false
}
const remove = async ({ docId }) => {
    const { code } = await helpApi.remove(docId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

const save = async () => {
    if (!Object.keys(menu.selected).length) return
    saving.value = true
    const { code } = await helpApi.setContent({
        docId: menu.selected.docId,
        docFile: docFile.value || '',
    })
    if (code === 0) {
        message.success('保存成功')
    }
    saving.value = false
}
const open = async () => {
    visible.value = true
    await reload()
}

defineExpose({
    open,
})
</script>

<style scoped lang="less">
.left {
    width: 300px;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .operate {
        display: flex;
    }

    :deep(.ant-tree) {
        margin-top: 10px;
        overflow: hidden auto;
        flex: auto;
        background: none;
    }

    :deep(.ant-tree-title) {
        display: flex;
        align-items: center;

        &:hover {
            .anticon {
                display: block;
            }
        }

        .anticon {
            font-size: 18px;
            display: none;
        }
    }
}

.right {
    flex: 1;
    display: flex;
    flex-direction: column;
    margin-left: 10px;
    overflow: hidden;

    .editor {
        flex: 1;

        :deep(.md-editor-toolbar) {
            display: initial;
        }
    }
}
</style>
