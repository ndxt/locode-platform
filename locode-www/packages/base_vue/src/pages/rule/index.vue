<template>
  <div class="panel_div">
    <Form
      layout="inline"
      :items="reloadRuleItem({ reload })"
      :data="params"
      @finish="reload"
      style="margin-bottom: 10px"
    >
      <template #operation>
        <SetRule v-if="isSA" @ok="reload" />
      </template>
    </Form>
    <Table ref="TableRef" column="resourceRuleColumn" :query="ruleApi.list">
      <template #ruleType="row">
        <DictSelect v-model:value="row.ruleType" readonly catalogCode="RULE_TYPE" />
      </template>
      <template #operation="row">
        <template v-if="isSA">
          <template v-if="topUnit === row.topUnit">
            <SetRule :row="row" @ok="reload" />
            <a-popconfirm
              :title="`删除规则（${row.formulaName}）？`"
              @confirm="remove(row)"
              placement="topRight"
            >
              <DeleteOutlined class="red" />
            </a-popconfirm>
          </template>
          <template v-else>
            <SetRule :row="row" readonly @ok="reload" />
          </template>
        </template>
      </template>
    </Table>
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { ruleApi } from '@/api';
import { Form, Table, DictSelect } from '@/components';
import { reloadRuleItem } from './form_items';
import SetRule from './operation/setRule.vue';

const TableRef = ref(null);
const store = useStore();
const topUnit = computed(() => store.getters.userInfo?.topUnit);
const isSA = computed(() => store.state.isSystem || store.state.isAdmin);
const params = reactive({});
const reload = async () => {
  const { ruleName, ruleType } = params;
  await TableRef.value.reload({
    topUnit: topUnit.value,
    ruleType: ruleType,
    '(like)ruleName_lk': ruleName,
  });
};
const remove = async ({ ruleId }) => {
  const { code } = await ruleApi.remove(ruleId);
  if (code === 0) {
    message.success('删除成功');
    await reload();
  }
};

onMounted(reload);
</script>

<style scoped lang="less">
.panel_div {
  flex-direction: column;
}
</style>
