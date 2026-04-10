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
        <a-tab-pane key="1" tab="基本信息/角色用户" />
        <a-tab-pane key="2" tab="业务权限" />
      </a-tabs>
      <template v-if="active === '1'">
        <a-descriptions v-if="Object.keys(roleMenu.selected).length">
          <a-descriptions-item label="编码">{{ roleMenu.selected.roleCode }}</a-descriptions-item>
          <a-descriptions-item label="名称">{{ roleMenu.selected.roleName }}</a-descriptions-item>
          <a-descriptions-item label="类型">{{ roleMenu.types[roleMenu.selected.roleType] }}</a-descriptions-item>
          <a-descriptions-item label="描述">{{ roleMenu.selected.roleDesc }}</a-descriptions-item>
        </a-descriptions>
        <Empty v-else />
        <template v-if="!isG">
          <Form layout="inline" :items="reloadRoleUserItem" :data="roleUser.params" @finish="roleUser.reload"
            style="margin-bottom: 10px">
            <template #operation>
              <SetRoleUser v-if="Object.keys(roleMenu.selected).length" :role="roleMenu.selected"
                :disabledUser="roleUser.listUser" @ok="roleUser.reload" />
            </template>
          </Form>
          <Table ref="UserTableRef" column="systemRoleUserColumn" :query="powerApi.listRoleUser">
            <template #operation="row">
              <a-popconfirm :title="`从角色（${roleMenu.selected.roleName}）中删除用户（${row.userName}）？`" placement="topRight"
                @confirm="roleUser.remove(row)">
                <DeleteOutlined class="red" />
              </a-popconfirm>
            </template>
          </Table>
        </template>
      </template>
      <template v-else>
        <a-tree v-if="Object.keys(roleMenu.selected).length" blockNode checkable autoExpandParent
          v-model:checkedKeys="rolePower.optIds" :selectable="false" :treeData="rolePower.power"
          @check="rolePower.check">
          <template #title="{ title, optApiId, isBlue }">
            <span :class="{ orange: optApiId, blue: isBlue }">{{ title }}</span>
          </template>
        </a-tree>
        <Empty v-else class="center" />
      </template>
    </div>
  </div>
</template>

<script setup>
import { h, ref, reactive, computed, onMounted, nextTick } from 'vue'
import { useStore } from 'vuex'
import { message, Popconfirm } from 'ant-design-vue'
import { DeleteOutlined } from '@ant-design/icons-vue'
import { powerApi, ddeApi } from '@/api'
import { Form, Table, Empty } from '@/components'
import { reloadRoleUserItem } from './form_items'
import SetRole from './operation/setRole.vue'
import SetRoleUser from './operation/setRoleUser.vue'

const UserTableRef = ref(null)
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const { DEFAULT_ROLE } = store.state.config
const isG = computed(() => roleMenu.selected.roleType === 'G')
const active = ref('1')
const reloadRight = async () => {
  await nextTick()
  if (!isG.value) {
    active.value === '1' ? await roleUser.reload() : await rolePower.reload()
  }
}
const roleMenu = reactive({
  loading: false,
  hasRole: false,
  data: [],
  selected: {},
  openKeys: ['GD'],
  types: { F: '系统内置的', G: '全局的', D: '租户（机构）角色', S: '业务系统角色', A: '虚拟的，代表全部，用于查询' },
  reload: async () => {
    roleMenu.loading = true
    roleMenu.data = []
    roleMenu.selected = {}
    rolePower.optIds = []
    const children = [...DEFAULT_ROLE]
    const { code, data } = await powerApi.listRole({
      topUnit: topUnit.value,
      hasRole: roleMenu.hasRole,
    })
    if (code === 0 && data && data.length) {
      children.push(...data)
    }
    roleMenu.handleData(children)
    roleMenu.data = [{
      key: 'GD',
      label: '租户角色',
      children,
    }]
    roleMenu.select({ item: roleMenu.data[0].children[0] })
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
  select: async ({ item }) => {
    const { roleType, roleCode } = item
    if (roleType === 'G') {
      roleMenu.selected = item
    } else {
      const { code, data } = await powerApi.getRole({
        topUnit: topUnit.value,
        roleCode,
      })
      if (code === 0 && data) {
        roleMenu.selected = data
      }
    }
    await reloadRight()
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
    topUnit: topUnit.value,
  },
  listUser: [],
  reload: async () => {
    roleUser.params.roleCode = roleMenu.selected.roleCode
    roleUser.listUser = await UserTableRef.value.reload(roleUser.params)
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
  power: [],
  optIds: [],
  init: async () => {
    const { code, data } = await ddeApi.apiTree(topUnit.value)
    if (code === 0) {
      rolePower.handleData(data)
      rolePower.power = data || []
      rolePower.markParentBlue()
    }
  },
  reload: async () => {
    const { code, data } = await powerApi.listRolePower(roleMenu.selected.roleCode)
    if (code === 0) {
      rolePower.optIds = data.map(m => m.optApiId)
      rolePower.markParentBlue()
    }
  },
  handleData: (data = []) => {
    data.forEach(v => {
      const {
        modules, optApis,
        optApiId, optName,
        moduleId, moduleName,
        applicationId, appName
      } = v
      v.checkable = !!optApiId
      v.key = optApiId || moduleId || applicationId
      v.title = optName || moduleName || appName
      if ((modules && modules.length) || (optApis && optApis.length)) {
        v.children = modules || optApis
        rolePower.handleData(v.children)
      }
    })
  },
  markParentBlue: () => {
    const selectedOptIds = new Set(rolePower.optIds.map(String))
    const mark = (nodes = []) => {
      let hasSelectedChild = false
      nodes.forEach(node => {
        node.isBlue = false
        const selfSelected = node.optApiId ? selectedOptIds.has(String(node.optApiId)) : false
        const childSelected = node.children?.length ? mark(node.children) : false
        node.isBlue = !node.optApiId && childSelected
        hasSelectedChild = hasSelectedChild || selfSelected || childSelected
      })
      return hasSelectedChild
    }
    mark(rolePower.power)
  },
  check: async (_, { node: { dataRef, checked } = {} }) => {
    if (!dataRef.optApiId) return
    if (!checked) {
      const { code } = await powerApi.addRolePower({
        roleCode: roleMenu.selected.roleCode,
        optApiId: dataRef.optApiId,
      })
      if (code === 0) {
        message.success('设置成功')
      }
    } else {
      const { code } = await powerApi.removeRolePower(roleMenu.selected.roleCode, dataRef.optApiId)
      if (code === 0) {
        message.success('设置成功')
      }
    }
    rolePower.markParentBlue()
  },
})

onMounted(() => {
  roleMenu.reload()
  rolePower.init()
})
</script>

<style scoped lang="less">
.panel_div {
  .left {
    flex: 1;
    display: flex;
    flex-direction: column;
    overflow: hidden;

    .ant-menu {
      margin-top: 10px;
      flex: auto;

      :deep(.ant-menu-item) {
        height: 30px;
        padding-right: 5px;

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

      :deep([data-menu-id="GD"]) {
        font-weight: bold;
      }
    }
  }

  .right {
    flex: 2;
    display: flex;
    flex-direction: column;
    margin-left: 20px;
    overflow: hidden;

    :deep(.ant-tree-treenode) {
      padding: 0 !important;
    }
  }
}
</style>
