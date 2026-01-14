<template>
    <IconSelect v-model="value" />
    <Upload osId="locode" path="static" text="导入" />
</template>

<script setup>
import { ref } from 'vue'
import { IconSelect, Upload } from '@/components'

const value = ref('')

</script>

<style scoped lang="less"></style>