<template>
    <a-float-button-group trigger="hover" type="primary">
        <template #icon>
            <AppstoreAddOutlined />
        </template>
        <a-float-button v-for="(v, i) in tools" :key="i" :tooltip="v.title" @click="v.open">
            <template #icon>
                <component :is="v.icon" :class="v.color" />
            </template>
        </a-float-button>
    </a-float-button-group>
    <Info ref="InfoRef" />
    <File ref="FileRef" />
    <Help ref="HelpRef" />
    <AI ref="AIRef" />
</template>

<script setup>
import { ref, computed } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'
import { PlayCircleOutlined, AlignLeftOutlined, FolderOutlined, QuestionCircleOutlined } from '@ant-design/icons-vue'
import Info from './info.vue'
import File from './file.vue'
import Help from './help.vue'
import AI from './ai.vue'

const InfoRef = ref(null)
const FileRef = ref(null)
const HelpRef = ref(null)
const AIRef = ref(null)
const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const tools = [
    { title: '运行', icon: PlayCircleOutlined, color: 'green', open: () => running() },
    { title: '信息', icon: AlignLeftOutlined, color: 'blue', open: () => InfoRef.value.open() },
    { title: '文件', icon: FolderOutlined, color: 'orange', open: () => FileRef.value.open() },
    { title: '文档', icon: QuestionCircleOutlined, color: '', open: () => HelpRef.value.open() },
    // { title: 'AI', icon: RobotOutlined, color: 'red', open: () => AIRef.value.open() },
]
const running = () => {
    window.open(appApi.preview(appInfo.value.applicationId))
}
</script>

<style scoped lang="less"></style>
