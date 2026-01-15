<template>
    <div class="panel_div">
        <div class="left">
            <div class="search">
                <a-input allowClear v-model:value="unitMenu.params" placeholder="请输入名称或代码" />
                <template v-if="isSA">
                    <SetUnit v-if="Object.keys(unitMenu.selected).length" :parent="unitMenu.selected"
                        @ok="unitMenu.reload" />
                    <SyncLDAP />
                </template>
            </div>
            <a-spin v-if="unitMenu.loading" class="center" />
            <template v-else>
                <a-tree v-if="unitMenu.tree.length" blockNode autoExpandParent :treeData="unitMenu.tree"
                    :loadData="unitMenu.loadData" :selectedKeys="[unitMenu.selected?.unitCode]"
                    v-model:expandedKeys="unitMenu.expandKeys" :fieldNames="{ key: 'unitCode', title: 'unitName' }"
                    @select="(key, { node }) => unitMenu.select(node)">
                    <template #title="row">
                        <span style="flex: auto;">{{ row.unitName }}</span>
                        <SetUnit v-if="isSA" :row="row" @ok="unitMenu.reload" />
                        <a-popconfirm :title="`删除机构（${row.unitName}）？`" @confirm="unitMenu.remove(row)">
                            <DeleteOutlined v-if="isSA && row?.isLeaf" class="red" />
                        </a-popconfirm>
                    </template>
                </a-tree>
                <Empty v-else class="center" />
            </template>
        </div>

        <div class="right">
            <a-tabs v-model:activeKey="active" @change="reloadRight">
                <a-tab-pane key="1" tab="机构信息" />
                <a-tab-pane key="2" tab="机构用户" />
                <a-tab-pane v-if="isSA" key="3" tab="待用户确认" />
            </a-tabs>
            <template v-if="active === '1'">
                <a-descriptions v-if="Object.keys(unitMenu.selected).length">
                    <a-descriptions-item label="代码">{{ unitMenu.selected.unitCode }}</a-descriptions-item>
                    <a-descriptions-item label="编码">{{ unitMenu.selected.depNo }}</a-descriptions-item>
                    <a-descriptions-item label="父机构">{{ unitMenu.selected.parentUnit }}</a-descriptions-item>
                    <a-descriptions-item label="名称">{{ unitMenu.selected.unitName }}</a-descriptions-item>
                    <a-descriptions-item label="简称">{{ unitMenu.selected.unitShortName }}</a-descriptions-item>
                    <a-descriptions-item label="英文名">{{ unitMenu.selected.englishName }}</a-descriptions-item>
                    <a-descriptions-item label="排序">{{ unitMenu.selected.unitOrder }}</a-descriptions-item>
                    <a-descriptions-item label="类别">
                        <DictSelect v-model="unitMenu.selected.unitType" readonly catalogCode="DT" />
                    </a-descriptions-item>
                    <a-descriptions-item label="标签">{{ unitMenu.selected.unitTag }}</a-descriptions-item>
                    <a-descriptions-item label="状态">
                        <a-tag :bordered="false" :color="unitStatus.color">{{ unitStatus.text }}</a-tag>
                    </a-descriptions-item>
                    <a-descriptions-item label="描述">{{ unitMenu.selected.unitDesc }}</a-descriptions-item>
                </a-descriptions>
                <Empty v-else class="center" />
            </template>
            <template v-else-if="active === '2'">
                <a-form :model="unitUser.params" layout="inline" @finish="unitUser.reload" style="margin-bottom: 10px">
                    <a-form-item label="姓名" name="userName">
                        <a-input v-model:value="unitUser.params.userName" allowClear />
                    </a-form-item>
                    <a-form-item label="岗位" name="userStation">
                        <DictSelect v-model="unitUser.params.userStation" catalogCode="ST" @change="unitUser.reload" />
                    </a-form-item>
                    <a-form-item label="职务" name="userRank">
                        <DictSelect v-model="unitUser.params.userRank" catalogCode="RT" @change="unitUser.reload" />
                    </a-form-item>
                    <a-form-item label="关系" name="relType">
                        <DictSelect v-model="unitUser.params.relType" catalogCode="UserUnitRelType"
                            @change="unitUser.reload" />
                    </a-form-item>
                    <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
                    <template v-if="isSA && Object.keys(unitMenu.selected).length">
                        <SetUnitUser :unit="unitMenu.selected" @ok="unitUser.reload" />
                        <InviteUser :unit="unitMenu.selected" />
                    </template>
                </a-form>
                <Table ref="UserTableRef" :column="isSA ? 'systemUnitUserColumn' : 'systemUnitUserColumnHideO'"
                    :query="orgApi.listUnitUser">
                    <template #operation="row">
                        <template v-if="isSA">
                            <SetUnitUser :row="row" @ok="unitUser.reload" />
                            <a-popconfirm :title="`从机构（${unitMenu.selected.unitName}）中删除用户（${row.userName}）？`"
                                placement="topRight" @confirm="unitUser.remove(row)">
                                <DeleteOutlined class="red" />
                            </a-popconfirm>
                        </template>
                    </template>
                </Table>
            </template>
            <template v-else-if="active === '3'">
                <a-form :model="userWait.params" layout="inline" @finish="userWait.reload" style="margin-bottom: 10px">
                    <a-form-item label="姓名" name="userName">
                        <a-input v-model:value="userWait.params.userName" allowClear />
                    </a-form-item>
                    <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
                </a-form>
                <Table ref="WaitTableRef" column="systemUnitUserWaitColumn" :query="orgApi.applyList">
                    <template #operation="row">
                        <a-popconfirm :title="`撤销邀请（${row.userName}）？`" @confirm="userWait.revoke(row)">
                            <a-tooltip title="撤销" placement="left">
                                <UndoOutlined />
                            </a-tooltip>
                        </a-popconfirm>
                    </template>
                </Table>
            </template>
        </div>
    </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message } from 'ant-design-vue'
import { orgApi } from '@/api'
import { searchTree } from '@/utils'
import { Empty, Table, DictSelect } from '@/components'
import SyncLDAP from './operation/syncLDAP.vue'
import SetUnit from './operation/setUnit.vue'
import SetUnitUser from './operation/setUnitUser.vue'
import InviteUser from './operation/inviteUser.vue'

const UserTableRef = ref(null)
const WaitTableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const isSA = computed(() => store.state.isSystem || store.state.isAdmin)
const active = ref('1')
const reloadRight = async () => {
    await nextTick()
    switch (active.value) {
        case '2':
            await unitUser.reload()
            break;
        case '3':
            await userWait.reload()
            break;
    }
}
const unitStatus = computed(() => {
    switch (unitMenu.selected.unitStatus) {
        case 'T':
            return { text: '生效中', color: 'green' }
        case 'F':
            return { text: '已失效', color: 'red' }
    }
})
const unitMenu = reactive({
    loading: false,
    params: '',
    data: [],
    tree: computed(() => searchTree(unitMenu.data, unitMenu.params, { keys: ['unitName', 'unitCode'] })),
    selected: {},
    expandKeys: [],
    reload: async () => {
        unitMenu.loading = true
        unitMenu.data = []
        unitMenu.selected = {}
        unitMenu.expandKeys = []
        const { code, data: { objList } = {} } = await orgApi.listUnit({
            topUnit: userInfo.value.topUnit,
            pageSize: 999,
        })
        if (code === 0 && objList && objList?.length) {
            unitMenu.data = objList
            unitMenu.select(unitMenu.data[0])
            unitMenu.expandKeys = [unitMenu.data[0].unitCode]
        }
        unitMenu.loading = false
    },
    loadData: async parent => {
        const { topUnit, unitCode } = parent
        const { code, data } = await orgApi.listSubUnit({
            topUnit,
            parentUnitCodes: unitCode,
        })
        if (code === 0) {
            if (data) {
                data.forEach(v => v.unitCode = `${unitCode}-${v.unitCode}`) // 不应该这样拼
                unitMenu.setChildren(unitCode, data)
            } else {
                parent.isLeaf = true
            }
        }
    },
    setChildren: (pid, subData, parent = unitMenu.data) => {
        for (const item of parent) {
            if (pid === item.unitCode) {
                item.children = subData
            } else if (item.children && item.children.length) {
                unitMenu.setChildren(pid, subData, item.children)
            }
        }
    },
    select: async ({ unitCode }) => {
        unitMenu.selected = {}
        const { code, data } = await orgApi.getUnit({
            topUnit: userInfo.value.topUnit,
            unitCode,
        })
        if (code === 0 && data) {
            unitMenu.selected = data
            await reloadRight()
        }
    },
    remove: async ({ unitCode }) => {
        const { code } = await orgApi.removeUnit(unitCode)
        if (code === 0) {
            message.success('删除成功')
            await unitMenu.reload()
        }
    },
})
const unitUser = reactive({
    params: {
        topUnit: userInfo.value.topUnit,
    },
    reload: async () => {
        unitUser.params.unitCode = unitMenu.selected.unitCode
        await UserTableRef.value.reload(unitUser.params)
    },
    remove: async ({ userUnitId }) => {
        const { code } = await orgApi.removeUserUnit(userUnitId)
        if (code === 0) {
            message.success('删除成功')
            await unitUser.reload()
        }
    },
})
const userWait = reactive({
    params: {
        topUnit: userInfo.value.topUnit,
        applyType: 'T',
    },
    reload: async () => {
        await WaitTableRef.value.reload(userWait.params)
    },
    revoke: async ({ userCode }) => {
        const { code, data } = await orgApi.cancelInvite({
            topUnit: userInfo.value.topUnit,
            userCode,
        })
        if (code === 0) {
            message.success(data.message)
            await userWait.reload()
        }
    },
})

onMounted(unitMenu.reload)
</script>

<style scoped lang="less">
.panel_div {
    .search {
        display: flex;
    }

    .ant-form {

        .ant-input-affix-wrapper,
        .ant-select {
            width: 130px;
        }
    }

    .left {
        flex: 3;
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
        flex: 7;
        display: flex;
        flex-direction: column;
        margin-left: 20px;
        overflow: hidden;
    }
}
</style>
