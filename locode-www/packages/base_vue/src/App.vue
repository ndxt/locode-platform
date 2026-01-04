<template>
  <a-config-provider :locale="locale" :theme="theme">
    <a-layout :class="{ useDark }">
      <Header v-if="useHeader" />
      <a-layout-content>
        <router-view />
      </a-layout-content>
    </a-layout>
    <Footer />
  </a-config-provider>
</template>

<script setup>
import { onMounted, computed } from 'vue'
import { useStore } from 'vuex'
import { message, notification } from 'ant-design-vue'
import dayjs from 'dayjs'
import 'dayjs/locale/zh-cn'
import { Header, Footer } from '@/components'

const store = useStore()
const locale = computed(() => store.state.locale)
const theme = computed(() => store.state.theme)
const useDark = computed(() => store.getters.useDark)
const useHeader = computed(() => store.getters.useHeader)

onMounted(() => {
  const dark = localStorage.getItem('dark_lc')
  dark && store.dispatch('setTheme', JSON.parse(dark))
  message.config({ top: '30px' })
  notification.config({
    duration: 20,
    maxCount: 5,
    placement: 'bottomRight',
  })
  dayjs.locale('zh-cn')
})
</script>
