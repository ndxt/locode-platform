<template>
    <a-drawer v-model:open="visible" title="AI" placement="right" :width="500" :closable="false"
        :maskStyle="{ background: 'transparent' }">
        AI
    </a-drawer>
</template>

<script setup>
import { ref } from 'vue'

const visible = ref(false)
const open = () => {
    visible.value = true
}

defineExpose({
    open,
})
</script>

<style scoped lang="less"></style>
