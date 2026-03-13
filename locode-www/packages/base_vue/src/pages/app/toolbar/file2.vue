<template>
    <a-drawer v-model:open="visible" :title="library.libraryName || '文件库'" placement="right" :width="500"
        :closable="false" :maskStyle="{ background: 'transparent' }">
        <a-breadcrumb>
            <a-breadcrumb-item v-for="(v, i) in paths" :key="i">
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
            <ul v-if="fileList.length > 0">
                <li v-for="(v, i) in fileList" :key="i">
                    <a-dropdown :trigger="['contextmenu']">
                        <div class="item">
                            <a-checkbox v-if="!v.folder" class="file-checkbox" :checked="selected.includes(v.id)"
                                @change="event => toggleRow(v.id, event.target.checked)" />
                            <a-badge class="icon" :count="v.versions > 1 ? v.versions : 0">
                                <FolderOutlined v-if="v.folder" style="color: #f8b700;" />
                                <img v-else-if="['jpg', 'jpeg', 'png', 'bmp', 'gif'].includes(v.fileType)"
                                    :src="fileApi.preview(v.accessToken)" />
                                <component v-else :is="getIcon(v.fileType).icon"
                                    :style="{ color: getIcon(v.fileType).color }" />
                            </a-badge>
                            <div>
                                <span>{{ v.fileName }}</span>
                                <div class="tip">
                                    <span>{{ v.ownerName }}</span>
                                    <span>{{ v.createTime }}</span>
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
import { libraryApi, folderApi } from '@/api'
import { getCache } from '@/utils'
import { Empty } from '@/components'

const store = useStore()
const userInfo = getCache('userInfo')
const appInfo = computed(() => store.state.appInfo)
const visible = ref(false)
const loading = ref(false)
const library = ref({})
const fileList = ref([])
const selected = ref([])
const paths = ref([{ folderId: '-1', folderName: '. .' }])
const open = async () => {
    visible.value = true
    await init()
    await reload()
}
const init = async () => {
    loading.value = true
    const { code, data } = await libraryApi.get(appInfo.value.applicationId)
    if (code === 0) {
        library.value = data
    }
    loading.value = false
}
const reload = async () => {
    loading.value = true
    fileList.value = []
    // const { code, data: { objList } = {} } = await folderApi.list({
    //     topUnit: userInfo.topUnit,
    //     groupId: appInfo.value.applicationId,
    //     pageSize: -1,
    // })
    // if (code === 0) {
    //     fileList.value = objList || []
    // }
    loading.value = false
}
const checkedAll = computed({
    get() {
        return fileList.value.length > 0 && selected.value.length === fileList.value.length
    },
    set(value) {
        selected.value = value ? fileList.value.map(row => row.id) : []
    },
})
const toggleAll = event => {
    checkedAll.value = event.target.checked
}
const toggleRow = (id, checked) => {
    if (checked) {
        if (!selected.value.includes(id)) selected.value.push(id)
        return
    }
    selected.value = selected.value.filter(key => key !== id)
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
    align-content: flex-start;
    margin-top: 10px;
    flex-direction: column;

    li {
        display: flex;
        align-items: center;
        margin: 3px 0;
        padding: 0 5px;
        border: 1px solid transparent;
        border-radius: 5px;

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
            cursor: pointer;

            .file-checkbox {
                margin-right: 5px;
                flex-shrink: 0;
            }

            .icon {
                display: flex;
                justify-content: center;
                align-items: center;
                height: 40px;
                flex: none;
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

                >span {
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
</style>
