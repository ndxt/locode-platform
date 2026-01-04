<template>
    <a-image :src="captcha" :width="60" :preview="false" style="cursor: pointer" @click="getCaptcha" />
</template>

<script setup>
import { ref, onMounted, defineExpose } from 'vue'
import { authApi } from '@/api'

const captcha = ref('')
const getCaptcha = async () => {
    const res = await authApi.captcha()
    if (res) {
        captcha.value = URL.createObjectURL(res)
    }
}

onMounted(getCaptcha)
defineExpose({
    getCaptcha,
})
</script>

<style scoped lang="less"></style>