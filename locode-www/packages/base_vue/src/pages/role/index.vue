<template>
  <div class="panel_div">
    <div class="left">
      <div class="search">
        <a-checkbox v-model:checked="roleMenu.hasRole" @change="roleMenu.reload">仅显示有角色的应用</a-checkbox>
        <SetRole @ok="roleMenu.reload" />
      </div>
      <a-spin v-if="roleMenu.loading" class="center" />
      <template v-else>
        <a-menu v-if="roleMenu.data.length" :items="roleMenu.data" :selectedKeys="[roleMenu.selected?.roleCode]"
          v-model:openKeys="roleMenu.openKeys" mode="inline" @select="roleMenu.select" />
        <Empty v-else class="center" />
      </template>
    </div>

    <div class="right">
      <a-tabs v-model:activeKey="active" size="small" @change="reloadRight">
        <a-tab-pane key="1" tab="角色信息" />
        <a-tab-pane key="2" tab="角色用户" :disabled="isG" />
        <a-tab-pane key="3" tab="业务权限" />
      </a-tabs>
      <template v-if="active === '1'">
        <a-descriptions v-if="Object.keys(roleMenu.selected).length">
          <a-descriptions-item label="编码" span="3">{{ roleMenu.selected.roleCode }}</a-descriptions-item>
          <a-descriptions-item label="名称" span="3">{{ roleMenu.selected.roleName }}</a-descriptions-item>
          <a-descriptions-item label="类型" span="3">
            {{ roleMenu.types[roleMenu.selected.roleType] }}
          </a-descriptions-item>
          <a-descriptions-item label="描述" span="3">{{ roleMenu.selected.unitDesc }}</a-descriptions-item>
        </a-descriptions>
        <Empty v-else class="center" />
      </template>
      <template v-else-if="active === '2'">
        <a-form :model="roleUser.params" layout="inline" @finish="roleUser.reload" style="margin-bottom: 10px">
          <a-form-item label="姓名" name="userName">
            <a-input v-model:value="roleUser.params.userName" allowClear />
          </a-form-item>
          <a-button class="blue" htmlType="submit" style="margin: 0 5px;">搜索</a-button>
          <SetRoleUser v-if="Object.keys(roleMenu.selected).length" :role="roleMenu.selected" @ok="roleUser.reload" />
        </a-form>
        <Table ref="UserTableRef" column="systemRoleUserColumn" :query="powerApi.listRoleUser">
          <template #operation="row">
            <a-popconfirm :title="`从角色（${roleUser.selected.roleName}）中删除用户（${row.userName}）？`" placement="topRight"
              @confirm="roleUser.remove(row)">
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
        </Table>
      </template>
      <template v-else-if="active === '3'">
        <!-- <a-tree v-if="Object.keys(roleMenu.selected).length" blockNode checkable
          v-model:checkedKeys="roleInfo.rolePower" v-model:expandedKeys="roleInfo.expandedKeys" :selectable="false"
          :fieldNames="roleInfo.fieldNames" :treeData="power" style="margin-left: 20px;">
          <template #title="{ text, optMethod }">
            <span :class="{ orange: optMethod === 'api' }">{{ text }}</span>
          </template>
  </a-tree>
  <Empty v-else class="center" /> -->
      </template>
    </div>
  </div>
</template>

<script setup>
import { h, ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message, Popconfirm } from 'ant-design-vue'
import { DeleteOutlined } from '@ant-design/icons-vue'
import { powerApi } from '@/api'
import { Empty, Table } from '@/components'
import SetRole from './operation/setRole.vue'
import SetRoleUser from './operation/setRoleUser.vue'

const UserTableRef = ref(null)
const store = useStore()
const userInfo = computed(() => store.state.userInfo)
const power = computed(() => store.state.power)
const isG = computed(() => roleMenu.selected.roleType === 'G')
const active = ref('1')
const reloadRight = async () => {
  await nextTick()
  switch (active.value) {
    case '2':
      await roleUser.reload()
      break
  }
}
const roleMenu = reactive({
  loading: false,
  hasRole: false,
  data: [],
  selected: {},
  openKeys: [],
  types: { F: '系统内置的', G: '全局的', D: '租户（机构）角色', S: '业务系统角色', A: '虚拟的，代表全部，用于查询' },
  reload: async () => {
    roleMenu.loading = true
    roleMenu.data = []
    roleMenu.selected = {}
    roleMenu.openKeys = []
    const { code, data } = await powerApi.listRole({
      topUnit: userInfo.value.topUnit,
      hasRole: roleMenu.hasRole,
    })
    if (code === 0 && data && data.length) {
      roleMenu.handleData(data)
      roleMenu.data = [{
        key: 'GD',
        label: '租户角色',
        children: data
      }]
      roleMenu.select(roleMenu.data[0].children[0])
      roleMenu.openKeys = [roleMenu.data[0].roleCode]
    }
    roleMenu.loading = false
  },
  handleData: data => {
    if (!data && !data.length) return
    data.forEach(v => {
      const { roleCode, roleName, roleType } = v
      v.key = roleCode
      v.label = roleName
      if (!['F', 'G'].includes(roleType)) {
        v.label = h('div', {
          style: { display: 'flex', alignItems: 'center' },
        }, [
          h('span', { style: { flex: 'auto' } }, roleName),
          h(SetRole, { row: v, onOk: roleMenu.reload }),
          h(Popconfirm, {
            title: `删除角色（${roleName}）？`,
            onConfirm: () => roleMenu.remove(v),
          }, () => h(DeleteOutlined, { class: 'red' }))
        ])
      }
    })
  },
  select: async ({ roleCode }) => {
    roleMenu.selected = {}
    isG.value && (active.value = '1')
    const { code, data } = await powerApi.getRole({
      topUnit: userInfo.value.topUnit,
      roleCode,
    })
    if (code === 0 && data) {
      roleMenu.selected = data
      await reloadRight()
    }
  },
  remove: async ({ roleCode }) => {
    const { code } = await powerApi.removeRole(roleCode)
    if (code === 0) {
      message.success('删除成功')
      await roleMenu.reload()
    }
  },
})
const roleUser = reactive({
  params: {
    topUnit: userInfo.value.topUnit,
  },
  reload: async () => {
    roleUser.params.roleCode = roleMenu.selected.roleCode
    await UserTableRef.value.reload(roleUser.params)
  },
  remove: async ({ userCode }) => {
    const { code } = await powerApi.removeUserRole(userCode, roleMenu.select.roleCode)
    if (code === 0) {
      message.success('删除成功')
      await roleUser.reload()
    }
  },
})
const rolePower = reactive({
  reload: async () => {
    const p = await powerApi.getPower()
    roleInfo.expandedKeys = []
    roleInfo.expandedKeys1 = []
    handleMenu(p.data.data)
    roleInfo.expandedKeys1 = roleInfo.expandedKeys
    store.commit('setState', {
      power: p.data.data || [],
    })
  },
  handleData: (data = []) => {
    data.forEach(v => {
      if (v.children && v.children.length) {
        handleMenu(v.children)
      }
      if (v.optMethods && v.optMethods.length) {
        v.children = [].concat(v.optMethods.map(m => ({ ...m, text: m.optName })), v?.children || [])
      }
    })
  }
})

onMounted(() => {
  roleMenu.reload()
  // reloadPower()
})
</script>

<style scoped lang="less">
.panel_div {
  .ant-form {

    .ant-input-affix-wrapper {
      width: 130px;
    }
  }

  .left {
    flex: 3;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .search {
      display: flex;
      justify-content: space-between;
      align-items: center;
    }

    .ant-menu {
      margin-top: 10px;
      overflow: hidden auto;
      flex: auto;
      background: none;
      border: none;

      :deep(.ant-menu-item) {
        height: 30px;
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
