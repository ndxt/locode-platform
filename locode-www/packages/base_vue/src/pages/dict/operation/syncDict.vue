<template>
  <ModalTool ref="Modal" title="同步数据字典" :after="afterOpen" :submit="ok">
    <template v-slot:button>
      <a-button type="primary" style="margin-right: 8px;">
        <CloudUploadOutlined />
        同步
      </a-button>
    </template>
    <a-form ref="Form" :model="query" :labelCol="{ span: 4 }">
      <a-form-item required label="资源" name="resId">
        <a-select v-model:value="query.resId" :options="resources" :filter-option="filterMeta" show-search
          @change="onChangeRes"></a-select>
      </a-form-item>
      <a-form-item required label="表" name="tableId">
        <a-select v-model:value="query.tableId" :options="tables" :filter-option="filterMeta" show-search
          @change="onChangeMeta"></a-select>
      </a-form-item>
      <a-row v-if="query.tableId">
        <a-col :span="24">
          <a-form-item required label="值字段" name="valueKey">
            <a-select v-model:value="query.valueKey" :options="columns" :disabled="!query.tableId"
                      :filter-option="filterMeta" show-search></a-select>
          </a-form-item>
        </a-col>
        <a-col :span="24">
          <a-form-item required label="标题字段" name="titleKey">
            <a-select v-model:value="query.titleKey" :options="columns" :disabled="!query.tableId"
                      :filter-option="filterMeta" show-search></a-select>
          </a-form-item>
        </a-col>
      </a-row>
      <a-row v-if="query.tableId">
        <a-col :span="24">
          <a-form-item label="排序字段" name="orderKey">
            <a-select allow-clear v-model:value="query.sort" :disabled="!query.tableId" :options="columns"
                      :filter-option="filterMeta" show-search></a-select>
          </a-form-item>
        </a-col>
        <a-col :span="24" v-if="query.sort">
          <a-form-item label="顺序" name="sort">
            <a-select v-model:value="query.order">
              <a-select-option value="asc">正序</a-select-option>
              <a-select-option value="desc">倒序</a-select-option>
            </a-select>
          </a-form-item>
        </a-col>
      </a-row>
      <a-form-item label="过滤参数" name="params" v-if="query.tableId">
        <a-textarea v-model:value="query.params" placeholder="输入形如：name=admin&type=tree"></a-textarea>
      </a-form-item>
    </a-form>
  </ModalTool>
</template>

<script>
import { CloudUploadOutlined } from "@ant-design/icons-vue";
import ModalTool from "@/components/commons/ModalTool.vue";
import { getcolumns, getDataBaseListByRole, getDataList, getListCombineTables } from "@/api/metadata";
import resources from "@/api/resources";
import { mapState } from "vuex";
import { message } from "ant-design-vue";

const decode = val => {
  if (!val) return val;
  return val.replace(/&quot;/g, '"');
}
export default {
  name: "SetDictAsyncOperation",
  components: {
    ModalTool,
    CloudUploadOutlined,
  },
  props: {
    osId: String,
    catalogCode: String,
    data: Object,
  },
  emits: ['ok'],
  data() {
    return {
      loading: false,
      resources: [],
      tables: [],
      columns: [],
      query: {
        resId: undefined,
        tableId: undefined,
        params: '',
        valueKey: '',
        titleKey: '',
        sort: '',
        order: 'asc',
      },
    }
  },
  computed: {
    ...mapState(['appInfo']),
  },
  methods: {
    async afterOpen() {
      if (this.data?.catalogDesc) {
        try {
          this.query = JSON.parse(decode(this.data.catalogDesc));
        } catch (e) { }
      }
      const pageSize = 99999999;
      const osId = this.osId
      const res = await resources.getDataBase({ pageSize, sourceType: "D", osId });
      this.resources = res.data.data.objList.map(o => ({
        value: o.databaseCode,
        label: o.databaseName,
        children: [],
      }));
    },
    filterMeta(inputValue, option) {
      return (option.label || option.title).toLowerCase().indexOf(inputValue.toLowerCase()) > -1;
    },
    async onChangeRes(databaseCode) {
      if (!databaseCode) {
        this.tables = [];
        this.query.tableId = undefined;
        return;
      }
      const pageSize = 99999999;
      const params = {
        pageSize,
        databaseCode,
        tableType: "T",
      }
      this.loading = true;
      const res = await getListCombineTables({ params })
      this.tables = res.data.data.objList.map(o => ({
        value: o.tableId,
        label: `${o.tableLabelName} (${o.tableName.toUpperCase()})`,
        name: o.tableLabelName,
      }));
      this.query.tableId = undefined;
      this.loading = false;
    },
    async onChangeMeta(tableId) {
      if (!tableId) {
        this.columns = [];
        return;
      }
      const pageSize = 99999999;
      const params = {
        pageSize,
        tableId,
      }
      this.loading = true;
      const res = await getcolumns({ params })
      this.columns = res.data.data.objList.map(o => ({
        value: o.propertyName,
        title: o.fieldLabelName,
        ...o,
      }));
      this.loading = false;
    },
    async ok() {
      try {
        await this.$refs.Form.validate();

        const {
          tableId,
          valueKey,
          titleKey,
          order,
          sort,
          params: queryParams,
        } = this.query;
        const params = {
          pageSize: 99999999,
          order,
          sort,
          ...(queryParams ? queryParams.split('&').reduce((pre, cur) => {
            const [key, value] = cur.split('=');
            return {
              ...pre,
              [key]: value,
            }
          }, {}) : {})
        }
        const { data: res } = await getDataList(tableId, params);
        if (res.code !== 0) return false;

        const data = res.data.objList.map((o, i) => ({
          dataCode: o[valueKey],
          dataValue: o[titleKey],
          dataOrder: i + 1,
          dataTag: "T",
          id: this.catalogCode ? {
            dataCode: o[valueKey],
            catalogCode: this.catalogCode,
          } : undefined,
        }));

        // 暂存query信息
        if (this.data) {
          this.data.catalogDesc = JSON.stringify(this.query);
        }

        console.log(data);
        this.$emit('ok', data);
        return true;
      } catch (e) {
        message.error('请检查表单项')
        console.error(e)

        return false
      }
    }
  },
}
</script>
