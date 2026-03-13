<template>
    <a-float-button-group trigger="hover" type="primary">
        <template #icon>
            <AppstoreAddOutlined />
        </template>
        <a-float-button tooltip="运行">
            <template #icon>
                <PlayCircleOutlined class="green" @click="preview" />
            </template>
        </a-float-button>
        <Info />
        <File />
        <AI />
    </a-float-button-group>
</template>

<script setup>
import { computed } from 'vue'
import { useStore } from 'vuex'
import { appApi } from '@/api'
import Info from './info.vue'
import File from './file.vue'
import AI from './ai.vue'

const store = useStore()
const appInfo = computed(() => store.state.appInfo)
const preview = () => window.open(appApi.preview(appInfo.value.applicationId))
</script>

<style scoped lang="less"></style>
