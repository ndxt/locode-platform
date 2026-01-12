<template>
    <div class="panel">
        <a-menu mode="inline" v-model:selectedKeys="selected" v-model:openKeys="openKey" @select="select">
            <div v-for="(v, i) in menu" :key="i">
                <a-sub-menu v-if="!v.disabled" :key="v.key">
                    <template #icon>
                        <component :is="v.icon" style="font-size: 18px;" />
                    </template>
                    <template #title>{{ v.title }}</template>
                    <div v-for="j in v.childrens" :key="j.key">
                        <a-menu-item v-if="!j.disabled" :key="j.key">
                            <template #icon>
                                <component :is="j.icon" style="font-size: 18px;" />
                            </template>
                            {{ j.title }}
                        </a-menu-item>
                    </div>
                </a-sub-menu>
            </div>
        </a-menu>
        <router-view></router-view>
    </div>
</template>

<script setup>
import { ref, computed, watch } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'

const route = useRoute()
const router = useRouter()
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSystem = ref(true) //computed(() => store.state.isSystem)
const isAdmin = ref(true) //computed(() => store.state.isAdmin)
const isSA = computed(() => isSystem.value || isAdmin.value)
const selected = ref([route.name || 'Unit'])
const openKey = ref(['1', '2', '3', '4'])
const menu = computed(() => [
    {
        key: '1',
        icon: 'AlignLeftOutlined',
        title: '基础信息',
        childrens: [
            { key: 'unit', icon: 'DeploymentUnitOutlined', title: '机构维护' },
            { key: 'user', icon: 'IdcardOutlined', title: '用户管理' },
            { key: 'log', icon: 'FileSearchOutlined', title: '系统日志' },
            { key: 'calendar', icon: 'CalendarOutlined', title: '企业日历' },
        ],
    },
    {
        key: '2',
        icon: 'ApartmentOutlined',
        title: '部门管理',
        // disabled: userInfo.value.tenantRole.indexOf('orgadmin') < 0,
        childrens: [
            { key: 'deptUnit', icon: 'DeploymentUnitOutlined', title: '部门机构' },
            { key: 'deptUser', icon: 'IdcardOutlined', title: '部门用户' },
        ],
    },
    {
        key: '3',
        icon: 'ControlOutlined',
        title: '系统管理',
        disabled: !isSA.value,
        childrens: [
            { key: 'menu', icon: 'MenuOutlined', title: '菜单管理' },
            { key: 'role', icon: 'SkinOutlined', title: '角色管理' },
            { key: 'mobile', icon: 'AppstoreOutlined', title: 'App管理' },
        ],
    },
    {
        key: '4',
        icon: 'TeamOutlined',
        title: '租户信息',
        disabled: !isSA.value,
        childrens: [
            { key: 'lessee', icon: 'UserOutlined', title: '当前租户' },
            { key: 'tenant', icon: 'UsergroupAddOutlined', title: '租户管理', disabled: !isSystem.value },
        ],
    },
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
//             selected.value = ['Unit']
//             select({ key: 'Unit' })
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
    }

    :deep(.panel_div) {
        padding: 20px;
        display: flex;
        flex: auto;
        overflow: hidden;
    }
}
</style>
