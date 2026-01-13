<template>
  <!-- <div class="content lessee_content">
    <template v-if="user.userInfo.topUnit">
      <SpinTool :loading="loading" tip="正在提交...">
        <div class="tit">
          <label>基本信息</label>
          <template v-if="user.userInfo.tenantRole === 'OWN'">
            <a-button v-if="disabled" type="primary" class="edit" @click="disabled = false">
              <EditOutlined />编辑
            </a-button>
            <template v-else>
              <a-button @click="cancel">取消</a-button>
              <a-button type="primary" @click="save" style="margin-left: 10px;">保存</a-button>
            </template>
          </template>
        </div>
        <a-form ref="FormRef" :model="formData" :rules="formRule">
          <div style="flex: 0 0 50%;">
            <a-form-item label="租户编号" name="topUnit">
              <a-input v-model:value="formData.topUnit" disabled />
            </a-form-item>
            <a-form-item label="归属人" name="ownUser">
              <UserSelect v-model="formData.ownUser" disabled />
            </a-form-item>
            <a-form-item label="租户名称" name="unitName">
              <a-input v-model:value="formData.unitName" placeholder="请输入租户名称" :disabled="disabled" />
            </a-form-item>
            <a-form-item name="remarks" label="描述">
              <a-textarea v-model:value="formData.remarks" :placeholder="`${disabled ? '' : '请输入描述'}`"
                :autoSize="{ minRows: 4, maxRows: 4 }" :disabled="disabled" />
            </a-form-item>
          </div>
          <div class="img">
            <a-form-item label="租户Logo">
              <img v-if="formData.picId && disabled" :src="fileAsk.download(formData.picId)" />
              <UploadFile v-if="!disabled" isImage text="上传Logo" :viewImg="formData.picId"
                @change="fileId => formData.picId = fileId || ''" />
            </a-form-item>
            <a-form-item label="租户图标">
              <img v-if="formData.logoFileId && disabled" :src="fileAsk.download(formData.logoFileId)" />
              <UploadFile v-if="!disabled" isImage text="上传图标" :viewImg="formData.logoFileId"
                @change="fileId => formData.logoFileId = fileId || ''" />
            </a-form-item>
          </div>
        </a-form>
      </SpinTool>

      <div class="tit">
        <label>资源应用情况</label>
        <span style="font-size: 14px; color: #116dff; font-style: oblique;">如需扩充资源，请联系平台客服</span>
      </div>
      <SpinTool v-if="reading" center />
      <ul v-else>
        <li v-for="(v, k) in natural" :key="k">
          <div>
            <label>{{ resource[`${k}Count`] || 0 }}</label>
            <span> / {{ resource[`${k}NumberLimit`] || 0 }}</span>
          </div>
          <div>{{ v }}</div>
        </li>
      </ul>

      <div class="tit">
        <label>管理员</label>
        <AddTenantAdminOperation :admins="admins" @ok="reloadAdmin" />
      </div>
      <TableTool isPage ref="TableRef" columnName="tenantAdminSystemColumn" queryName="queryTenantUser">
        <template v-slot:roleCode="row">{{ roleText[row.roleCode] || '' }}</template>
        <template v-slot:operation="row">
          <ConfirmTool :title="`确认删除管理员 [${row.userName}] ？`" @submit="removeAdmin(row)">
            <DeleteOutlined />
          </ConfirmTool>
        </template>
      </TableTool>

      <div class="tit">
        <label>转让 / 注销</label>
      </div>
      <div v-if="!isSystem && user.userInfo.tenantRole === 'OWN'" class="warn">
        <div>
          <TransferTenantAdminOperation @ok="reload" />
          <label>归属人转让后，将失去对租户的管理权限，请谨慎操作！</label>
        </div>
        <div>
          <a-button danger type="primary" style="width: 125px;" @click="remove">
            <DeleteOutlined />注销租户
          </a-button>
          <label>此操作有风险，租户注销后，租户下的所有信息都将被删除，请谨慎操作！</label>
          <RemoveTenantOperation ref="RemoveRef" />
        </div>
      </div>
      <div v-else style="color: #b5b5b5; margin-left: 20px;">暂无操作权限</div>
    </template>
    <EmptyTool v-else text="暂无登录租户" />
  </div> -->
</template>

<script setup>
// import { ref, computed, reactive, watch, onMounted } from 'vue'
// import { useStore } from 'vuex'
// import { message } from 'ant-design-vue'
// import { UserSelect } from '@/components'
// import { setTenant, getTenantResource, removeTenantRole } from '../../api/tenant'
// import { fileAsk } from '../../api/system'
// import { dangerRemove } from '../commons/utils'
// import AddTenantAdminOperation from '../operations/AddTenantAdminOperation.vue'
// import TransferTenantAdminOperation from '../operations/TransferTenantAdminOperation.vue'
// import RemoveTenantOperation from '../operations/RemoveTenantOperation.vue'

// const store = useStore()
// const user = computed(() => store.state.user)
// const isSystem = computed(() => store.state.tenant.system)
// const loading = ref(false)
// const reading = ref(false)
// const disabled = ref(false)
// const FormRef = ref(null)
// const TableRef = ref(null)
// const RemoveRef = ref(null)
// const formData = reactive({})
// const formRule = {
//   unitName: [{ required: true, message: '请输入租户名称' }],
// }
// const natural = { os: '应用', database: '资源数量', user: '人员', unit: '机构' }
// const roleText = { OWN: '租户创建人', ZHGLY: '租户管理员', ZHZY: '租户组员', tenantadmin: '租户管理员', orgadmin: '部门管理员' }
// const resource = ref({})
// const admins = ref([])
// const reload = async () => {
//   if (!user.value || !user.value.userInfo.topUnit || !user.value.userTenants || !user.value.userTenants.length) return false

//   disabled.value = true
//   formData.value = Object.assign({}, user.value.userTenants.filter(d => d.topUnit === user.value.userInfo.topUnit)[0] || {})
//   await reloadResource()
//   await reloadAdmin()
// }
// const reloadResource = async () => {
//   reading.value = true
//   resource.value = {}
//   const res = await getTenantResource({
//     params: {
//       topUnit: formData.topUnit,
//     },
//   })

//   if (res.data.code === 0) {
//     resource.value = res.data.data
//   }
//   reading.value = false
// }
// const reloadAdmin = async () => {
//   admins.value = TableRef.value && await TableRef.value.reload({
//     params: {
//       groupId: formData.topUnit,
//     },
//   })
// }
// const save = async () => {
//   await FormRef.value.validate()
//   loading.value = true
//   const res = await setTenant(formData)

//   if (res.data.code === 0) {
//     message.success('保存成功')
//     loading.value = false
//     await store.dispatch('reloadUser')
//     await reload()
//   }
//   loading.value = false
// }
// const cancel = async () => {
//   disabled.value = true
//   formData.value = Object.assign({}, user.value.userTenants.filter(d => d.topUnit === user.value.userInfo.topUnit)[0] || {})
//   FormRef.value && await FormRef.value.clearValidate()
// }
// const removeAdmin = async data => {
//   const res = await removeTenantRole({
//     topUnit: data.groupId,
//     memberUserCode: data.userCode,
//     roleCode: data.roleCode,
//   })

//   res.data.code === 0 && message.success('删除成功')
//   await reload()
// }
// const remove = () => {
//   dangerRemove(`注销当前租户：[${user.value.userInfo.topUnitName}]`, () => RemoveRef.value.Modal.open())
// }

// watch(
//   () => user.value.userInfo.topUnit,
//   async () => await reload(),
// )
// onMounted(reload)
</script>

<style scoped lang="less">
// @import '../configs/panel';

// .lessee_content .ant-form .ant-form-item-label {
//   width: 85px;
// }

// .content {
//   margin: 0 auto;
//   padding: 0 20px;
//   width: 1000px;
//   flex-direction: column;
//   overflow: auto !important;

//   .tit:not(:last-of-type) {
//     margin-top: 20px;
//   }

//   .ant-form {
//     display: flex;
//     flex-wrap: wrap;

//     .ant-form-item {
//       flex: 0 0 50%;
//       padding-left: 30px;
//       margin-bottom: 15px;
//     }
//   }

//   .ant-table-wrapper {
//     flex: none;
//   }

//   .img {
//     flex: 0 0 50%;

//     img {
//       width: 80px;
//       height: 80px;
//       margin-right: 10px;
//     }
//   }

//   ul {
//     display: flex;

//     li {
//       flex: 25%;
//       display: flex;
//       background: @bg_color;
//       border-radius: @bd_radius;
//       flex-direction: column;
//       margin: 0 10px;
//       align-items: center;
//       height: 130px;
//       justify-content: center;

//       div {
//         margin: 5px 0;

//         label {
//           font-size: 30px;
//           color: @hover_color;
//         }

//         span {
//           color: @tip_color;
//           font-size: 18px;
//         }
//       }
//     }
//   }

//   .warn {
//     margin-left: 100px;

//     >div {
//       display: flex;
//       align-items: center;

//       &:not(:first-of-type) {
//         margin-top: 20px;
//       }

//       &:first-of-type label {
//         color: #FE9901;
//       }

//       &:last-of-type label {
//         color: #ff7875;
//       }

//       label {
//         margin-left: 10px;
//       }
//     }
//   }
// }
</style>
