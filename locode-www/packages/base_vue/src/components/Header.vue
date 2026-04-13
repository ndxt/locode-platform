<template>
    <a-layout-header>
        <div style="flex: auto">{{ route?.meta?.title ?? '' }}</div>
        <div className="other">
            <a-tooltip title="应用">
                <HomeOutlined @click="to('application')" />
            </a-tooltip>
            <a-tooltip title="资源">
                <DatabaseOutlined @click="to('database')" />
            </a-tooltip>
            <a-tooltip title="系统">
                <SettingOutlined @click="to('unit')" />
            </a-tooltip>
            <a-tooltip :title="useDark ? '浅色' : '深色'">
                <img :src="getImgUrl(`icon_${useDark ? 'sun' : 'moon'}.png`)" width="22" height="22"
                    :style="{ filter: useDark ? 'invert(1)' : 'none' }" style="cursor: pointer" @click="clickDark" />
            </a-tooltip>
            <a-dropdown placement="bottom">
                <span class="tenant">
                    {{ userInfo?.tenant?.tenantName || '暂无租户' }} / {{ userInfo.userName }}（{{ tenantRole }}）
                </span>
                <template #overlay>
                    <a-menu v-if="!!route.path.indexOf('/app/')" :items="tenants" v-model:selectedKeys="selected"
                        @click="select" />
                </template>
            </a-dropdown>
            <a-tooltip title="个人设置">
                <a-avatar :src="fileApi.preview(userInfo.avatarImage)" @click="to('personal')">
                    <template #icon>
                        <UserOutlined />
                    </template>
                </a-avatar>
            </a-tooltip>
            <a-tooltip title="退出">
                <LogoutOutlined @click="logout" />
            </a-tooltip>
        </div>
    </a-layout-header>
</template>

<script setup>
import { ref, computed, onMounted } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { personalApi, fileApi } from '@/api'
import { getImgUrl } from '@/utils'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.getters.userInfo)
const tenantRole = computed(() => store.getters.getDict('TENANT_ROLE')?.find(f => f.dataCode === userInfo.value?.tenantRole)?.dataValue || '其他')
const useDark = computed(() => store.getters.useDark)
const tenants = computed(() => userInfo.value.tenants?.map(v => ({ key: v.topUnit, label: v.tenantName })) || [])
const clickDark = () => store.dispatch('setTheme', !useDark.value)
const to = name => router.push({ name })
const logout = () => store.dispatch('logout')

const selected = ref([])
const select = async ({ key }) => {
    selected.value = [key]
    await personalApi.setAppSet({
        topUnit: key,
    })
    await store.dispatch('reloadUser', 'appSet')
}

onMounted(async () => {
    selected.value = [userInfo.value.topUnit]
})
</script>

<style scoped lang="less">
header {
    height: 30px !important;
    line-height: normal !important;
    display: flex;
    align-items: center;
    padding: 0 10px !important;
    background: #fff !important;

    &:before {
        content: '乐扣';
        font-weight: bold;
        font-size: 18px;
        border-right: 1px solid;
        padding-right: 10px;
        margin-right: 10px;
        font-family: '幼圆';
    }

    .other {
        display: flex;
        align-items: center;

        &>* {
            margin: 0 5px;
        }

        &>.anticon {
            font-size: 20px;
        }

        .tenant {
            cursor: default;
        }

        .ant-avatar {
            cursor: pointer;
        }
    }

}

.useDark header {
    background: #141414 !important;
}
</style>
