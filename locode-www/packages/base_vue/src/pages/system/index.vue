<template>
    <div class="panel">
        <a-menu :items="items" v-model:selectedKeys="selected" v-model:openKeys="openKeys" mode="inline"
            @select="select" />
        <router-view></router-view>
    </div>
</template>

<script setup>
import { h, ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import {
    AlignLeftOutlined, DeploymentUnitOutlined, IdcardOutlined, FileSearchOutlined, CalendarOutlined,
    ApartmentOutlined,
    ControlOutlined, MenuOutlined, SkinOutlined, AppstoreOutlined,
    TeamOutlined, UserOutlined, UsergroupAddOutlined,
} from '@ant-design/icons-vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSystem = ref(true) //computed(() => store.state.isSystem)
const isAdmin = ref(true) //computed(() => store.state.isAdmin)
const isSA = computed(() => isSystem.value || isAdmin.value)
const selected = ref([route.name || 'unit'])
const openKeys = ref(['1', '2', '3', '4'])
const items = computed(() => [
    {
        key: '1',
        icon: () => h(AlignLeftOutlined),
        label: '基础信息',
        children: [
            { key: 'unit', icon: () => h(DeploymentUnitOutlined), label: '机构维护' },
            { key: 'user', icon: () => h(IdcardOutlined), label: '用户管理' },
            { key: 'log', icon: () => h(FileSearchOutlined), label: '系统日志' },
            { key: 'calendar', icon: () => h(CalendarOutlined), label: '企业日历' },
        ],
    },
    (
        // userInfo.value?.tenantRole?.indexOf('orgadmin') >= 0 ? {
        {
            key: '2',
            icon: () => h(ApartmentOutlined),
            label: '部门管理',
            children: [
                { key: 'deptUnit', icon: () => h(DeploymentUnitOutlined), label: '部门机构' },
                { key: 'deptUser', icon: () => h(IdcardOutlined), label: '部门用户' },
            ],
        }
        // } : undefined
    ),
    ...(
        isSA.value ? [{
            key: '3',
            icon: () => h(ControlOutlined),
            label: '系统管理',
            children: [
                { key: 'menu', icon: () => h(MenuOutlined), label: '菜单管理' },
                { key: 'role', icon: () => h(SkinOutlined), label: '角色管理' },
                { key: 'mobile', icon: () => h(AppstoreOutlined), label: 'App管理' },
            ],
        },
        {
            key: '4',
            icon: () => h(TeamOutlined),
            label: '租户信息',
            children: [
                { key: 'lessee', icon: () => h(UserOutlined), label: '当前租户' },
                (isSystem.value ? { key: 'tenant', icon: () => h(UsergroupAddOutlined), label: '租户管理' } : undefined),
            ],
        }] : []
    ),
])
const select = ({ key }) => {
    router.push({
        name: key,
    })
}

// watch(() => userInfo.value.topUnit,
//     () => {
//         if (!isSystem.value && (route.path.indexOf('tenant') >= 0)) {
//             message.error('您暂无权限查看此页面')
//             selected.value = ['unit']
//             select({ key: 'unit' })
//         }
//     },
//     { immediate: true },
// )
</script>

<style scoped lang="less">
.panel {
    display: flex;
    flex: auto;
    overflow: hidden;

    .ant-menu {
        flex: none;
        width: 200px;
        overflow: hidden auto;

        :deep(.anticon) {
            font-size: 18px;
        }
    }

    :deep(.panel_div) {
        padding: 20px;
        display: flex;
        flex: auto;
        overflow: hidden;
    }
}
</style>
