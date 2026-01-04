<template>
    <a-result class="not_found" status="404" title="404" subTitle="您访问的页面不存在！">
        <template #extra>
            <a-button @click="router.back()">返回</a-button>
        </template>
    </a-result>
</template>

<script setup>
import { useRouter } from 'vue-router'

const router = useRouter()
</script>

<style lang="less">
.not_found {
    flex: auto;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    background: url('@/image/login_bg.png') no-repeat center / cover;

    .ant-result-icon {
        margin: 0;
    }
}
</style>