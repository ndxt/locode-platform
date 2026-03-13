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
                <StarOutlined class="orange" />
                <FolderAddOutlined class="green" />
                <UploadOutlined class="blue" />
                <a-button type="primary" danger size="small" :disabled="!selected.length">
                    删除{{ selected.length ? `（${selected.length}）` : '' }}
                </a-button>
            </div>
        </div>
        <a-spin v-if="loading" class="center" />
        <template v-else>
            <ul v-if="list.length > 0" :class="{ useDark }">
                <li v-for="v in list" :key="v.folderId || v.fileId" @click="to(v)">
                    <a-dropdown :trigger="['contextmenu']">
                        <div class="item">
                            <a-checkbox v-if="v.fileId" :checked="selected.includes(v.fileId)"
                                @change="e => toggleRow(v.fileId, e.target.checked)" />
                            <a-badge class="icon" :count="v.versions > 1 ? v.versions : 0">
                                <FolderOutlined v-if="v.folderName" class="orange" />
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
                    </a-dropdown>
                </li>
            </ul>
            <Empty v-else class="center" />
        </template>
    </a-drawer>
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { libraryApi, folderApi, fileApi } from '@/api'
import { getCache } from '@/utils'
import { Empty } from '@/components'

const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const useDark = computed(() => store.getters.useDark)
const visible = ref(false)
const loading = ref(false)
const library = ref({})
const paths = ref([])
const selected = ref([])
const list = ref([])
const fileList = computed(() => list.value.filter(v => !v.folderId))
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
    const folderId = paths.value[paths.value.length - 1].folderId
    loading.value = true
    list.value = []
    const [
        { code: folderCode, data: folderData },
        { code: fileCode, data: fileData },
    ] = await Promise.all([folderApi.get(folderId), folderApi.list(folderId)])
    if (folderCode === 0) {
        list.value.push(...folderData)
    }
    if (fileCode === 0) {
        list.value.push(...fileData)
    }
    loading.value = false
}
const checkedAll = computed({
    get() {
        return fileList.value.length > 0 && selected.value.length === fileList.value.length
    },
    set(value) {
        selected.value = value ? fileList.value.map(m => m.fileId) : []
    },
})
const toggleAll = e => checkedAll.value = e.target.checked
const toggleRow = (fileId, checked) => {
    if (checked) {
        if (!selected.value.includes(fileId)) selected.value.push(fileId)
        return
    }
    selected.value = selected.value.filter(key => key !== fileId)
}
const to = async ({ folderId, folderName, fileId }) => {
    if (folderId) {
        paths.value.push({
            folderId,
            folderName,
        })
        await reload()
    } else {
        // const token = localStorage.getItem('accessToken')
        // window.open(`${fileAsk.view(row.accessToken)}?accessToken=${token}`)
    }
}
const back = async row => {
    if (loading.value) return
    paths.value = paths.value.splice(0, paths.value.indexOf(row) + 1)
    await reload()
}
const getIcon = type => {
    if (!type) type = ''
    switch (type.toLowerCase()) {
        case 'jpg':
        case 'jpeg':
        case 'png':
        case 'bmp':
            return { icon: 'FileImageOutlined', color: '#08979c' }
        // case 'gif':
        //   return { icon: 'FileGifOutlined', color: '#9c971f' }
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
            return { icon: 'FilePptOutlined', color: '#EB703B' }
        case 'pdf':
            return { icon: 'FilePdfOutlined', color: '#cf1322' }
        case 'txt':
            return { icon: 'FileTextOutlined', color: '#000000cc' }
        case 'zip':
        case 'rar':
        case 'iso':
            return { icon: 'FileZipOutlined', color: '#531dab' }
        default:
            return { icon: 'FileOutlined', color: '#7E96C6' }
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

    .anticon {
        margin: 0 5px;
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
                margin-left: 5px;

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

ul.useDark {
    .name {
        color: #fff;
    }
}
</style>
