<template>
    <UnitSelect v-model="value" />
</template>

<script setup>
import { ref } from 'vue'
import { UnitSelect } from '@/components'

const value = ref('')

</script>

<style scoped lang="less"></style>