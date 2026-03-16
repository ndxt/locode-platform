<template>
    <a-drawer v-model:open="visible" :title="library.libraryName || '文件库'" placement="right" :width="500"
        :closable="false" :maskStyle="{ background: 'transparent' }">
        <a-breadcrumb>
            <a-breadcrumb-item v-for="v in paths" :key="v.folderId">
                <a href="javascript:void(0);" @click="back(v)">{{ v.folderName }}</a>
            </a-breadcrumb-item>
        </a-breadcrumb>

        <div class="operate">
            <a-checkbox v-model:checked="checkedAll" @change="toggleAll">全选</a-checkbox>
            <div>
                <UploadFile :path="paths" @ok="reload" />
                <SetFolder :path="paths" @ok="reload" />
                <a-popconfirm :title="`删除选中的 ${selected.length} 个文件？`" :disabled="!selected.length"
                    @confirm="removeSelected">
                    <a-button type="primary" danger size="small" :disabled="!selected.length">
                        删除{{ selected.length ? `(${selected.length})` : '' }}
                    </a-button>
                </a-popconfirm>
            </div>
        </div>

        <a-spin v-if="loading" class="center" />
        <template v-else>
            <ul v-if="list.length > 0" :class="{ useDark }">
                <li v-for="v in list" :key="v.folderId || v.fileId" @click="to(v)">
                    <a-dropdown :trigger="['contextmenu']">
                        <div class="item">
                            <a-checkbox v-if="v.fileId" :checked="selected.includes(v.fileId)"
                                @click.stop="e => toggleRow(v.fileId, e.target.checked)" />
                            <a-badge class="icon" :count="v.versions > 1 ? v.versions : 0">
                                <FolderOutlined v-if="!v.fileId" class="orange" />
                                <img v-else-if="['jpg', 'jpeg', 'png', 'bmp', 'gif'].includes(v.fileType)"
                                    :src="fileApi.preview(v.fileId)" />
                                <component v-else :is="getIcon(v.fileType).icon"
                                    :style="{ color: getIcon(v.fileType).color }" />
                            </a-badge>
                            <div>
                                <span class="name">{{ v.folderName || v.fileName }}</span>
                                <div class="tip">
                                    <span>{{ v.lastUpdator || v.fileOwner }}</span>
                                    <span>{{ v.lastUpdateTime || v.createTime }}</span>
                                </div>
                            </div>
                        </div>

                        <template #overlay>
                            <a-menu>
                                <template v-if="!v.fileId">
                                    <a-menu-item>
                                        <SetFolder :row="v" :path="paths" @ok="reload" />
                                    </a-menu-item>
                                    <a-menu-item>
                                        <a download :href="fileApi.downloadFolder(v)">打包下载</a>
                                    </a-menu-item>
                                    <a-menu-divider />
                                    <a-popconfirm :title="`删除（${v.folderName}）？`" @confirm="removeFolder(v)">
                                        <a-menu-item class="red">删除</a-menu-item>
                                    </a-popconfirm>
                                </template>
                                <template v-else>
                                    <a-menu-item>
                                        <GetDetail :row="v" :path="paths" />
                                    </a-menu-item>
                                    <a-menu-item>
                                        <a download :href="fileApi.downloadFile(v.fileId)">下载</a>
                                    </a-menu-item>
                                    <a-menu-divider />
                                    <a-popconfirm :title="`删除（${v.fileName}）？`" @confirm="remove(v)">
                                        <a-menu-item class="red">删除</a-menu-item>
                                    </a-popconfirm>
                                </template>
                            </a-menu>
                        </template>
                    </a-dropdown>
                </li>
            </ul>
            <Empty v-else class="center" />
        </template>
    </a-drawer>
</template>

<script setup>
import { computed, ref } from 'vue'
import { message } from 'ant-design-vue'
import { useStore } from 'vuex'
import { fileApi, folderApi, libraryApi } from '@/api'
import { Empty } from '@/components'
import UploadFile from './operation/uploadFile.vue'
import GetDetail from './operation/getDetail.vue'
import SetFolder from './operation/setFolder.vue'

const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const useDark = computed(() => store.getters.useDark)

const visible = ref(false)
const loading = ref(false)
const library = ref({})
const paths = ref([])
const selected = ref([])
const list = ref([])
const open = async () => {
    visible.value = true
    await init()
    await reload()
}
const init = async () => {
    loading.value = true
    library.value = {}
    const { code, data } = await libraryApi.get(appInfo.value.applicationId)
    if (code === 0) {
        library.value = data
        paths.value = [{ folderId: data.libraryId, folderName: '. .' }]
    }
    loading.value = false
}

const reload = async () => {
    const folderId = paths.value[paths.value.length - 1]?.folderId || ''
    loading.value = true
    checkedAll.value = false
    selected.value = []
    list.value = []

    const [
        { code: folderCode, data: folderData },
        { code: fileCode, data: fileData }
    ] = await Promise.all([
        folderApi.get(folderId),
        folderApi.list(folderId),
    ])

    if (folderCode === 0) list.value.push(...folderData)
    if (fileCode === 0) list.value.push(...fileData)
    loading.value = false
}
const fileList = computed(() => list.value.filter(v => v.fileId))
const checkedAll = computed({
    get() {
        return fileList.value.length > 0 && selected.value.length === fileList.value.length
    },
    set(value) {
        selected.value = value ? fileList.value.map(m => m.fileId) : []
    },
})

const toggleAll = e => {
    const checked = e && typeof e === 'object' ? (e.target?.checked ?? e) : e
    checkedAll.value = checked
}

const toggleRow = (fileId, checked) => {
    if (checked) {
        if (!selected.value.includes(fileId)) selected.value.push(fileId)
        return
    }
    selected.value = selected.value.filter(key => key !== fileId)
}

const to = async ({ folderId, folderName, fileId }) => {
    if (!fileId) {
        paths.value.push({ folderId, folderName })
        await reload()
    } else {
        window.open(fileApi.preview(fileId))
    }
}

const back = async row => {
    if (loading.value) return
    paths.value = paths.value.slice(0, paths.value.indexOf(row) + 1)
    await reload()
}

const remove = async ({ fileId }) => {
    const { successCount } = await removeFiles([fileId])
    if (successCount > 0) {
        message.success('删除成功')
        await reload()
    }
}

const removeFolder = async ({ folderId }) => {
    const { code } = await folderApi.remove(folderId)
    if (code === 0) {
        message.success('删除成功')
        await reload()
    }
}

const removeSelected = async () => {
    if (!selected.value.length) return
    const { successCount, failCount } = await removeFiles(selected.value)
    if (successCount > 0) {
        message.success(`成功删除 ${successCount} 个文件`)
        await reload()
    }
    if (failCount > 0) {
        message.error(`删除失败 ${failCount} 个文件`)
    }
}

const removeFiles = async (fileIds = []) => {
    const results = await Promise.allSettled(fileIds.map(fileId => fileApi.remove(fileId)))
    const successCount = results.filter(item => item.status === 'fulfilled' && item.value?.code === 0).length
    return { successCount, failCount: fileIds.length - successCount }
}

const getIcon = type => {
    if (!type) type = ''
    switch (type.toLowerCase()) {
        case 'jpg':
        case 'jpeg':
        case 'png':
        case 'bmp':
            return { icon: 'FileImageOutlined', color: '#08979c' }
        case 'doc':
        case 'docx':
            return { icon: 'FileWordOutlined', color: '#096dd9' }
        case 'xls':
        case 'xlss':
        case 'xlsx':
        case 'xlsm':
        case 'csv':
            return { icon: 'FileExcelOutlined', color: '#389e0d' }
        case 'ppt':
        case 'pptx':
        case 'pps':
        case 'pot':
        case 'ppa':
            return { icon: 'FilePptOutlined', color: '#eb703b' }
        case 'pdf':
            return { icon: 'FilePdfOutlined', color: '#cf1322' }
        case 'txt':
            return { icon: 'FileTextOutlined', color: '#000000cc' }
        case 'zip':
        case 'rar':
        case 'iso':
            return { icon: 'FileZipOutlined', color: '#531dab' }
        default:
            return { icon: 'FileOutlined', color: '#7e96c6' }
    }
}

defineExpose({
    open,
})
</script>

<style scoped lang="less">
.operate {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-top: 10px;

    div {
        display: flex;

        &>* {
            margin: 0 5px;
        }
    }

    .anticon {
        font-size: 20px;
        cursor: pointer;
    }
}

ul {
    display: flex;
    margin-top: 10px;
    flex-direction: column;
    overflow: hidden auto;

    li {
        display: flex;
        align-items: center;
        border: 1px solid transparent;
        border-radius: 5px;
        cursor: pointer;

        &:hover {
            border-color: #1668dc;
        }

        span.anticon {
            font-size: 26px;
        }

        .item {
            flex: auto;
            display: flex;
            align-items: center;

            .icon {
                display: flex;
                justify-content: center;
                align-items: center;
                height: 30px;
                width: 30px;

                img {
                    max-width: 100%;
                    max-height: 100%;
                }
            }

            >div {
                margin-left: 5px;
                flex: auto;
                display: flex;
                flex-direction: column;

                .name {
                    word-break: break-all;
                }

                .tip {
                    display: flex;
                    justify-content: space-between;

                    span {
                        color: #b5b5b5;
                        font-size: 12px;
                    }
                }
            }
        }
    }
}

a[download] {
    padding: 5px 12px;
    display: block;
}

:deep(.ant-checkbox) {
    margin-right: 5px;
}

:deep(.open_span) {
    margin: 0;
    display: flex;

    .anticon {
        font-size: 20px;
    }
}

:deep(.ant-dropdown-menu-item .open_span) {
    padding: 5px 12px;
}

:deep(.ant-dropdown-menu-item) {
    padding: 0 !important;
}

:deep(.red) {
    color: #dc4446 !important;
    padding: 5px 12px !important;
}

ul.useDark {
    .name {
        color: #fff;
    }
}
</style>
