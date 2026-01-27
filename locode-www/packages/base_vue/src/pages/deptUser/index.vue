<template>
    <div class="panel_div">
        <div class="left">
            <div class="search">
                <a-input allowClear v-model:value="userList.params" placeholder="请输入姓名或代码" />
                <SetUser @ok="userList.reload" />
            </div>
            <a-spin v-if="userList.loading" class="center" />
            <template v-else>
                <a-tree v-if="userList.tree.length" blockNode defaultExpandAll :treeData="userList.tree"
                    :selectedKeys="[userList.selected?.userCode]" @select="(key, { node }) => userList.select(node)">
                    <template #title="row">
                        <span class="text" :class="{ unit: row.unitCode }">{{ row.title }}</span>
                        <template v-if="row.userCode">
                            <SetUser :row="row" @ok="userList.reload" />
                            <SetPassword :row="row" />
                            <a-popconfirm :title="`删除用户（${row.userName}）？`" @confirm="userList.remove(row)">
                                <DeleteOutlined class="red" @click.stop />
                            </a-popconfirm>
                        </template>
                    </template>
                </a-tree>
                <Empty v-else class="center" />
            </template>
        </div>

        <div class="right">
            <div class="title">基本信息</div>
            <a-descriptions v-if="Object.keys(userList.selected).length">
                <a-descriptions-item label="用户ID">{{ userList.selected.userCode }}</a-descriptions-item>
                <a-descriptions-item label="姓名">{{ userList.selected.userName }}</a-descriptions-item>
                <a-descriptions-item label="登录名">{{ userList.selected.loginName }}</a-descriptions-item>
                <a-descriptions-item label="主机构">{{ userList.selected.unitCode }}</a-descriptions-item>
                <a-descriptions-item label="类型">
                    <DictSelect v-model:value="userList.selected.userType" readonly catalogCode="UT" />
                </a-descriptions-item>
                <a-descriptions-item label="状态">
                    <a-tag :bordered="false" :color="userStatus.color">{{ userStatus.text }}</a-tag>
                </a-descriptions-item>
                <a-descriptions-item label="岗位">
                    <DictSelect v-model:value="userList.selected.userStation" readonly catalogCode="ST" />
                </a-descriptions-item>
                <a-descriptions-item label="职务">
                    <DictSelect v-model:value="userList.selected.userRank" readonly catalogCode="RT" />
                </a-descriptions-item>
                <a-descriptions-item label="职级">
                    <DictSelect v-model:value="userList.selected.postRank" readonly catalogCode="PR" />
                </a-descriptions-item>
                <a-descriptions-item label="关系">
                    <DictSelect v-model:value="userList.selected.relType" readonly catalogCode="relType" />
                </a-descriptions-item>
                <a-descriptions-item label="工号">{{ userList.selected.userWord }}</a-descriptions-item>
                <a-descriptions-item label="手机">{{ userList.selected.phoneNumber }}</a-descriptions-item>
                <a-descriptions-item label="邮箱">{{ userList.selected.emailId }}</a-descriptions-item>
                <a-descriptions-item label="排序">{{ userList.selected.userOrder }}</a-descriptions-item>
                <a-descriptions-item label="标签">{{ userList.selected.userTag }}</a-descriptions-item>
            </a-descriptions>
            <Empty v-else class="center" style="flex: 1;" />
            <div class="title">用户机构
                <SetUserUnit v-if="Object.keys(userList.selected).length" :user="userList.selected"
                    @ok="userUnitRole.reloadUnit" />
            </div>
            <Table ref="UnitTableRef" column="systemUserUnitColumn" :query="orgApi.listUserUnit" style="flex: 1;">
                <template v-slot:unitName="row">
                    <a-tooltip :title="`${row.unitPathName}/${row.unitName}`" placement="left">
                        {{ row.unitName }}
                    </a-tooltip>
                </template>
                <template v-slot:operation="row">
                    <SetUserUnit :row="row" @ok="userUnitRole.reloadUnit" />
                    <a-popconfirm :title="`删除用户（${userList.selected.userName}）的机构（${row.unitName}）中？`"
                        placement="topRight" @confirm="userUnitRole.removeUnit(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
            <div class="title">用户角色
                <SetUserRole v-if="Object.keys(userList.selected).length" :user="userList.selected"
                    @ok="userUnitRole.reloadRole" />
            </div>
            <Table ref="RoleTableRef" column="systemUserRoleColumn" :query="powerApi.listUserRole" style="flex: 1;">
                <template v-slot:operation="row">
                    <a-popconfirm :title="`删除用户（${userList.selected.userName}）的角色（${row.roleName}）？`"
                        placement="topRight" @confirm="userUnitRole.removeRole(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { userApi, orgApi, powerApi } from '@/api'
import { searchTree, flatTree, buildTree } from '@/utils'
import { Table, Empty, DictSelect } from '@/components'
import SetUser from '../user/operation/setUser.vue'
import SetPassword from '../user/operation/setPassword.vue'
import SetUserUnit from '../user/operation/setUserUnit.vue'
import SetUserRole from '../user/operation/setUserRole.vue'

const UnitTableRef = ref(null)
const RoleTableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const reloadRight = async () => {
    await nextTick()
    userUnitRole.reloadUnit()
    userUnitRole.reloadRole()
}
const userStatus = computed(() => {
    switch (userList.selected.userStatus) {
        case 'T':
            return { text: '在职', color: 'green' }
        case 'F':
            return { text: '离职', color: 'red' }
        case 'W':
            return { text: '未加入', color: 'orange' }
    }
})
const userList = reactive({
    loading: false,
    params: '',
    data: [],
    tree: computed(() => searchTree(userList.data, userList.params, { keys: ['title'] })),
    selected: {},
    reload: async () => {
        userList.loading = true
        userList.data = []
        userList.selected = {}
        const { topUnit } = userInfo.value
        const { code, data } = await orgApi.listSubUnitUser({
            topUnit,
            parentUnitCodes: topUnit,
        })
        if (code == 0 && data && data.length) {
            // 数据长得有点别扭，需要处理一下
            userList.data = flatTree(data, {
                subKey: 'subUnits',
                cb: node => {
                    const { unitCode, unitName, unitUsers = [] } = node
                    // 不管机构还是用户，统一用key、title来展示树
                    unitUsers.forEach(v => {
                        v.key = v.userCode
                        v.title = `${v.userName}（${v.loginName}）`
                    })
                    node.key = unitCode
                    node.title = unitName
                    node.children = unitUsers
                    delete node.unitUsers
                },
            })
            userList.data = buildTree(userList.data, {
                key: 'unitCode',
                parentKey: 'parentUnit',
            })
        }
        userList.loading = false
    },
    select: async ({ userCode }) => {
        if (!userCode) return
        const { code, data } = await userApi.get({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0 && data) {
            userList.selected = data
            await reloadRight()
        }
    },
    remove: async ({ userCode }) => {
        const { code } = await userApi.remove({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success('删除成功')
            await userList.reload()
        }
    },
})
const userUnitRole = reactive({
    reloadUnit: async () => {
        await UnitTableRef.value.reload({
            topUnit: userInfo.value.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    removeUnit: async ({ userUnitId }) => {
        const { code } = await orgApi.removeUserUnit(userUnitId)
        if (code === 0) {
            message.success('删除成功')
            await userUnitRole.reloadUnit()
        }
    },
    reloadRole: async () => {
        await RoleTableRef.value.reload({
            topUnit: userInfo.value.topUnit,
            userCode: userList.selected.userCode,
        })
    },
    removeRole: async ({ roleCode }) => {
        const { code } = await powerApi.removeUserRole(userList.selected.userCode, roleCode)
        if (code === 0) {
            message.success('删除成功')
            await userUnitRole.reloadRole()
        }
    },
})

onMounted(userList.reload)
</script>

<style scoped lang="less">
.panel_div {
    .search {
        display: flex;
    }

    .title {
        margin-bottom: 10px;
    }

    .left {
        flex: 1;
        display: flex;
        flex-direction: column;

        :deep(.ant-tree) {
            margin-top: 10px;
            overflow: hidden auto;
            flex: auto;
            background: none;
        }

        :deep(.ant-tree-title) {
            display: flex;
            align-items: center;

            .text {
                flex: auto;

                &.unit {
                    color: #878787;
                    cursor: default;
                }
            }

            &:hover {
                .anticon {
                    display: block;
                }
            }

            .anticon {
                font-size: 18px;
                display: none;
            }
        }
    }

    .right {
        flex: 2;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>