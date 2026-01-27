<template>
    <div class="panel_div">
        <div class="left">
            <Form layout="inline" :items="reloadUserItem({ reload: userList.reload })" :data="userList.params"
                @finish="userList.reload" style="margin-bottom: 10px">
                <template #operation>
                    <SetUser @ok="userList.reload" />
                </template>
            </Form>
            <Table ref="UserTableRef" :selection="{ type: 'radio' }" column="systemUserColumn"
                :query="orgApi.listSubUnitUser" @select="userList.select">
                <template v-slot:operation="row">
                    <SetUser :row="row" @ok="userList.reload" />
                    <SetPassword :row="row" />
                    <a-popconfirm :title="`删除用户（${row.userName}）？`" @confirm="userList.remove(row)">
                        <DeleteOutlined class="red" />
                    </a-popconfirm>
                </template>
            </Table>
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
import { Form, Table, Empty, DictSelect } from '@/components'
import { reloadUserItem } from './form_items'
import SetUser from '../user/operation/setUser.vue'
import SetPassword from '../user/operation/setPassword.vue'
import SetUserUnit from '../user/operation/setUserUnit.vue'
import SetUserRole from '../user/operation/setUserRole.vue'

const UserTableRef = ref(null)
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
    params: {
        topUnit: userInfo.value.topUnit,
        parentUnitCodes: userInfo.value.topUnit, // 暂无
    },
    selected: {},
    reload: async () => {
        userList.selected = {}
        await UserTableRef.value.reload(userList.params)
    },
    select: async ([row]) => {
        const { userCode } = row || {}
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
    .title {
        margin-bottom: 10px;
    }

    .left {
        flex: 1;
        display: flex;
        flex-direction: column;
        overflow: hidden;
    }

    .right {
        flex: 1;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>