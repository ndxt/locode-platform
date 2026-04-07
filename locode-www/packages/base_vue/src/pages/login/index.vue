<template>
  <div class="noAuth_bg">
    <div class="login-tabs">
      <div
        :class="['tab-item', { active: activeTab === 'password' }]"
        @click="activeTab = 'password'"
      >
        密码登录
      </div>
      <div
        :class="['tab-item', { active: activeTab === 'enterprise' }]"
        @click="activeTab = 'enterprise'"
      >
        企业账号登录
      </div>
    </div>
    <Form ref="FormRef" class="login-form" :items="currentItems" :data="formData" @finish="ok">
      <template #checkCode>
        <a-input v-model:value="formData.checkCode" placeholder="验证码">
          <template #suffix>
            <Captcha ref="CaptchaRef" />
          </template>
        </a-input>
      </template>
      <template #operation>
        <div class="other">
          <a @click="router.push({ name: 'retrieve' })">忘记密码？</a>
          <a @click="router.push({ name: 'register' })">注册账号</a>
        </div>
      </template>
    </Form>
    <SetPassword ref="SetPwdRef" :username="formData.username" />
  </div>
</template>

<script setup>
import { ref, reactive, computed, onMounted } from 'vue';
import { useRouter } from 'vue-router';
import { useStore } from 'vuex';
import { message } from 'ant-design-vue';
import { authApi, ldapApi } from '@/api';
import { getCache, setCache, delCache, getSecret, setSecret, getDeviceFingerprint } from '@/utils';
import { Form, Captcha } from '@/components';
import { loginItem, enterpriseLoginItem } from './form_items';
import SetPassword from './operation/setPassword.vue';

const FormRef = ref(null);
const CaptchaRef = ref(null);
const SetPwdRef = ref(null);
const router = useRouter();
const store = useStore();
const loading = ref(false);
const activeTab = ref('password');
const formData = reactive({});
const directoryOptions = ref([]);

const onChangeName = async () => {
  const user = getCache('saveMe');
  if (user && user[formData.username]) {
    formData.password = getSecret(user[formData.username]?.pwd);
    formData.autoLogin = true;
    await FormRef.value.Form.validateFields(['password']);
  } else {
    formData.password = '';
    formData.autoLogin = false;
  }
};

const currentItems = computed(() => {
  const base = { loading: loading.value, onChangeName };
  if (activeTab.value === 'enterprise') {
    return enterpriseLoginItem(base).map((item) =>
      item.key === 'directoryId'
        ? { ...item, property: { ...item.property, options: directoryOptions.value } }
        : item,
    );
  }
  return loginItem(base);
});

const loadDirectoryOptions = async () => {
  try {
    const res = await ldapApi.listCanLogin();
    if (res && res.data) {
      directoryOptions.value = res.data.map((item) => ({
        label: item.directoryName || item.name,
        value: item.directoryId || item.id,
      }));
      const savedDirectoryId = getCache('lastDirectoryId');
      if (savedDirectoryId) {
        formData.directoryId = savedDirectoryId;
      }
    }
  } catch (e) {
    console.error('Failed to load directory options:', e);
  }
};

onMounted(() => {
  loadDirectoryOptions();
});

const ok = async () => {
  await FormRef.value.Form.validate();
  loading.value = true;
  const { username, password, checkCode, autoLogin, directoryId } = formData;
  const prefix = window.$AESLogin ? 'aescbc:' : 'encode:';

  try {
    const loginSource = getDeviceFingerprint();
    if (activeTab.value === 'enterprise') {
      const { code, data } = await ldapApi.login({
        username: prefix + setSecret(username),
        password: prefix + setSecret(password),
        checkCode,
        autoLogin,
        directoryId,
        loginSource,
      });
      if (code === 0) {
        setCache('lastDirectoryId', directoryId);
        const { loginInfo } = await store.dispatch('reloadUser');
        if (loginInfo) {
          saveMe({ formData, loginInfo });
          go();
        } else {
          message.error('用户信息加载失败，请重试');
        }
      } else {
        formData.checkCode = '';
        CaptchaRef.value.getCaptcha();
      }
    } else {
      const { code, data } = await authApi.login({
        username: prefix + setSecret(username),
        password: prefix + setSecret(password),
        checkCode,
        autoLogin,
        loginSource,
      });
      if (code === 0) {
        const { loginInfo } = await store.dispatch('reloadUser');
        if (loginInfo) {
          saveMe({ formData, loginInfo });
          go();
        } else {
          message.error('用户信息加载失败，请重试');
        }
      } else {
        formData.checkCode = '';
        CaptchaRef.value.getCaptcha();
      }
    }
  } catch (e) {
    console.error('Login error:', e);
    formData.checkCode = '';
    CaptchaRef.value.getCaptcha();
  } finally {
    loading.value = false;
  }
};

const saveMe = ({ formData, loginInfo }) => {
  const { autoLogin, username, password } = formData;
  const { userCode, loginSource } = loginInfo;
  if (autoLogin) {
    setCache('saveMe', {
      [username]: {
        username,
        userCode,
        loginSource,
        pwd: setSecret(password),
      },
    });
  } else {
    delCache('saveMe', username);
  }
};

const go = () => {
  const route = getCache('lastRoute');
  if (route) {
    router.push(route);
  } else {
    router.push({ name: 'application' });
  }
};
</script>

<style scoped lang="less">
.login-tabs {
  display: flex;
  justify-content: center;
  margin-bottom: 24px;
  border-bottom: 1px solid #e8e8e8;

  .tab-item {
    padding: 12px 24px;
    cursor: pointer;
    color: #666;
    font-size: 16px;
    position: relative;
    transition: all 0.3s;

    &.active {
      color: #1890ff;
      font-weight: 500;

      &:after {
        content: '';
        position: absolute;
        bottom: -1px;
        left: 0;
        right: 0;
        height: 2px;
        background: #1890ff;
      }
    }

    &:hover {
      color: #1890ff;
    }
  }
}

.login-form {
  &:before {
    content: '';
  }
}
</style>
