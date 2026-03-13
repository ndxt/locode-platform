<template>
    <a-float-button-group trigger="hover" type="primary">
        <template #icon>
            <AppstoreAddOutlined />
        </template>
        <a-float-button v-for="(v, i) in tools" :key="i" :tooltip="v.title" @click="click(v)">
            <template #icon>
                <component :is="v.icon" :class="v.color" />
            </template>
        </a-float-button>
    </a-float-button-group>
    <Info ref="InfoRef" />
    <File ref="FileRef" />
    <AI ref="AIRef" />
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'
import { PlayCircleOutlined, AlignLeftOutlined, FolderOutlined, RobotOutlined } from '@ant-design/icons-vue'
import Info from './info.vue'
import File from './file2.vue'
import AI from './ai.vue'

const InfoRef = ref(null)
const FileRef = ref(null)
const AIRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const tools = [
    { title: '运行', icon: PlayCircleOutlined, color: 'green' },
    { ref: InfoRef, title: '信息', icon: AlignLeftOutlined, color: 'blue' },
    { ref: FileRef, title: '文件', icon: FolderOutlined, color: 'orange' },
    { ref: AIRef, title: 'AI', icon: RobotOutlined, color: 'pink' },
]
const click = ({ ref }) => {
    if (!ref) {
        window.open(appApi.preview(appInfo.value.applicationId))
    } else {
        ref.value.open()
    }
}
</script>

<style scoped lang="less"></style>
