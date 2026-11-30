<script setup lang="ts">
import { useData } from 'vitepress';

const { site, theme } = useData();
</script>

<template>
  <div class="documents-nav-title">
    <a :href="site.base">{{ theme.siteTitle }}</a>
  </div>
</template>
