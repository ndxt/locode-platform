<template>
    <a-layout-header style="background-image: linear-gradient(to right, #00bc6a, #f5f5f5)">
        <div style="flex: auto">{{ route?.meta?.title ?? '开发平台' }}</div>
        <div className="other">
            <a-tooltip title="应用">
                <HomeOutlined @click="to('application')" />
            </a-tooltip>
            <a-tooltip title="资源">
                <DatabaseOutlined @click="to('resource')"/>
            </a-tooltip>
            <a-tooltip title="系统">
                <SettingOutlined @click="to('unit')" />
            </a-tooltip>
            <a-tooltip title="个人设置">
                <span class="self" @click="to('personal')">
                    <span style="margin-right: 5px">{{ userInfo?.userName }}</span>
                    <a-avatar size="small">
                        <template #icon>
                            <UserOutlined />
                        </template>
                    </a-avatar>
                    <!-- :src="userInfo?.avatarImage && fileApi.preview(userInfo?.avatarImage)" -->
                </span>
            </a-tooltip>
            <a-tooltip :title="useDark ? '浅色' : '深色'">
                <img :src="getImgUrl(`icon_${useDark ? 'sun' : 'moon'}.png`)" width="22" height="22"
                    :style="{ filter: useDark ? 'invert(1)' : 'none' }" style="cursor: pointer" @click="clickDark" />
            </a-tooltip>
            <a-tooltip title="退出">
                <LogoutOutlined @click="logout" />
            </a-tooltip>
        </div>
    </a-layout-header>
</template>

<script setup>
import { computed } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { fileApi } from '@/api'
import { getImgUrl } from '@/utils'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const useDark = computed(() => store.getters.useDark)
const clickDark = () => store.dispatch('setTheme', !useDark.value)
const to = name => router.push({ name })
const logout = () => store.dispatch('logout')
</script>

<style scoped lang="less">
header {
    height: 30px !important;
    line-height: normal !important;
    display: flex;
    align-items: center;
    padding: 0 10px !important;

    &:before {
        content: '';
        height: 60%;
        width: 70px;
        background: url('@/image/header_logo.png') no-repeat left center / contain;
        border-right: 1px solid;
        padding-right: 10px;
        margin-right: 10px;
    }

    .other {
        display: flex;
        align-items: center;

        &>* {
            margin: 0 10px;
        }

        &>.anticon {
            font-size: 20px;
        }

        .self {
            display: flex;
            align-items: center;
            cursor: pointer;
        }
    }

}
</style>