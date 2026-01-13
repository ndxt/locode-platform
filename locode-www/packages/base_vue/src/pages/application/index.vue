<template>
    <IconSelect v-model="value" />
</template>

<script setup>
import { ref } from 'vue'
import { IconSelect } from '@/components'

const value = ref('')

</script>

<style scoped lang="less"></style>