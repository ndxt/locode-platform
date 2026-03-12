<template>
    <a-float-button tooltip="文件" @click="openDrawer">
        <template #icon>
            <FolderOutlined class="orange" />
        </template>
    </a-float-button>
    <a-drawer v-model:open="visible" placement="right" :width="560" :closable="false">
        <template #title>
            <div class="title_row">
                <div>文件</div>
                <div class="title_actions">
                    <StarOutlined class="orange" />
                    <FolderAddOutlined class="green" />
                    <UploadOutlined class="blue" />
                </div>
            </div>
        </template>
        <div class="file_header">
            <a-checkbox v-model:checked="checkedAll" @change="toggleAll">全选</a-checkbox>
            <a-button type="primary" danger size="small" :disabled="!selectedKeys.length">
                批量删除 ({{ selectedKeys.length }})
            </a-button>
        </div>
        <a-spin v-if="loading" class="center" />
        <template v-else>
            <ul v-if="fileList.length > 0" class="items">
                <li v-for="(v, i) in fileList" :key="i">
                    <a-dropdown :trigger="['contextmenu']">
                        <div class="item">
                            <a-checkbox v-if="!v.folder" class="file-checkbox" :checked="selectedKeys.includes(v.id)"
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
                        <!-- <template #overlay>
              <a-menu>
                <template v-if="!v.folder">
                  <a-menu-item>
                    <GetPaperFileOperation :row="v" :path="path" />
                  </a-menu-item>
                  <a-menu-item v-if="v.versions > 1">
                    <GetPaperVersionsOperation :row="v" :path="path" @ok="reload" />
                  </a-menu-item>
                  <a-menu-item v-if="!v.favoriteId" @click="addFavorite(v)">收藏</a-menu-item>
                  <a-menu-item>
                    <SetPaperFileOperation :row="v" :path="path" @ok="() => isFavorite ? reloadFavorite() : reload()" />
                  </a-menu-item>
                  <a-menu-item>
                    <a download :href="fileAsk.download(v.accessToken)">下载</a>
                  </a-menu-item>
                </template>
    <template v-else>
                  <a-menu-item>
                    <SetPaperOperation isEdit :row="v" :path="path" @ok="reload" />
                  </a-menu-item>
                  <a-menu-item>
                    <a download :href="fileAsk.downloadFolder(v.folderId)">打包下载</a>
                  </a-menu-item>
                </template>
    <a-menu-divider />
    <ConfirmTool :title="`确认${isFavorite ? '取消收藏' : '删除'}文件 [${v.fileName}] ？`" @submit="remove(v)">
        <a-menu-item style="color: #f5222d;">{{ isFavorite ? '取消收藏' : '删除' }}</a-menu-item>
    </ConfirmTool>
    </a-menu>
    </template> -->
                    </a-dropdown>
                </li>
            </ul>
            <Empty v-else class="center"/>
        </template>
    </a-drawer>
</template>

<script setup>
import { computed, ref } from 'vue'
import { fileApi } from '@/api'
import { Empty } from '@/components'

const visible = ref(false)
const loading = ref(false)
const selectedKeys = ref([])
const fileList = ref([])
const checkedAll = computed({
    get() {
        return fileList.value.length > 0 && selectedKeys.value.length === fileList.value.length
    },
    set(value) {
        selectedKeys.value = value ? fileList.value.map(row => row.id) : []
    },
})
const openDrawer = () => {
    visible.value = true
}
const toggleAll = event => {
    checkedAll.value = event.target.checked
}
const toggleRow = (id, checked) => {
    if (checked) {
        if (!selectedKeys.value.includes(id)) selectedKeys.value.push(id)
        return
    }
    selectedKeys.value = selectedKeys.value.filter(key => key !== id)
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
</script>

<style scoped lang="less">
.title_row {
    display: flex;
    align-items: center;
    justify-content: space-between;
}

.title_actions {
    display: flex;
    align-items: center;
    gap: 10px;
}

.title_actions :deep(.anticon) {
    font-size: 20px;
    cursor: pointer;
}

.file_header {
    display: flex;
    justify-content: space-between;
    align-items: center;
    margin-bottom: 12px;
}

.items {
    display: flex;
    align-content: flex-start;
    margin-top: 5px;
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
