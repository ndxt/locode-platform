<template>
    <div class="panel">
        <a-menu :items="items" v-model:selectedKeys="selected" mode="inline" :inlineIndent="10" @select="select" />
        <router-view></router-view>
    </div>
</template>

<script setup>
import { h, ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { CloudServerOutlined, ReadOutlined, VerifiedOutlined, CodeOutlined } from '@ant-design/icons-vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const selected = ref([route.name || 'database'])
const items = ref([
    { key: 'database', icon: () => h(CloudServerOutlined), label: '数据与服务' },
    { key: 'dict', icon: () => h(ReadOutlined), label: '数据字典' },
    { key: 'rule', icon: () => h(VerifiedOutlined), label: '校验规则' },
    { key: 'formula', icon: () => h(CodeOutlined), label: '权限表达式' },
])
const select = ({ key }) => {
    router.push({
        name: key,
    })
}

watch(
    () => userInfo.value.topUnit,
    () => location.reload(),
)
</script>

<style scoped lang="less">
.panel {
    display: flex;
    flex: auto;
    overflow: hidden;

    .ant-menu {
        flex: none;
        width: 150px;

        :deep(.anticon) {
            font-size: 18px;
        }
    }

    :deep(.panel_div) {
        padding: 10px;
        display: flex;
        flex: auto;
        overflow: hidden;
    }
}
</style>
