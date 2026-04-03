<template>
  <template v-if="readonly">
    {{ options.find((f) => f.resourceId === internalValue)?.resourceName || internalValue }}
  </template>
  <a-select
    v-else
    v-bind="$attrs"
    v-model:value="selectValue"
    showSearch
    :allowClear="allowClear"
    :options="options"
    optionFilterProp="resourceName"
    :dropdownMatchSelectWidth="false"
    :fieldNames="{ value: 'resourceId', label: 'resourceName' }"
    @change="change"
  />
</template>

<script setup>
import { ref, computed, onMounted, watch } from 'vue';
import { useStore } from 'vuex'
import { serviceApi, appApi } from '@/api';

const props = defineProps({
  value: { type: [String, Array], default: '', required: true },
  disabledOption: { type: Array, default: [] },
  readonly: { type: Boolean, default: false },
  allowClear: { type: Boolean, default: true },
  applicationId: { type: String, default: '' },
  resourceType: { type: String, default: '1' },
});
const emits = defineEmits(['update:value', 'change']);
const store = useStore()
const topUnit = computed(() => store.getters.userInfo?.topUnit)
const internalValue = ref(props.value);
const selectValue = computed({
  get: () => internalValue.value,
  set: (value) => emits('update:value', value),
});
const options = ref([]);
const reload = async () => {
  options.value = [];
  let result = { code: 0, data: { objList: [] } };
  if (props.applicationId) {
    result = await appApi.listServices({
      topUnit: topUnit.value,
      applicationId: props.applicationId,
      resourceType: 'D',
      pageSize: -1,
    });
  } else {
    result = await serviceApi.list({
      topUnit: topUnit.value,
      pageSize: -1,
    });
  }
  const { code, data } = result;
  if (code === 0) {
    const list = Array.isArray(data) ? data : data?.objList || [];
    list.forEach((v) => (v.disabled = props.disabledOption.includes(v.resourceId)));
    options.value = list;
  }
};
const change = (value, option) => emits('change', value, option);

watch(
  () => props.value,
  (v) => {
    internalValue.value = v;
  },
);
onMounted(reload);
</script>

<style scoped lang="less"></style>
