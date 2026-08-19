import React, { useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { claimPairing, loginWithPassword } from '../api';
import { saveStoredToken } from '../storage';
import { colors, sharedStyles } from '../styles';
import type { LoginScreenProps } from '../types';

export function LoginScreen({ navigation, route }: LoginScreenProps) {
  const { qrPayload } = route.params;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [checkCode, setCheckCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  async function submit() {
    if (!username.trim() || !password) {
      setError('请输入账号和密码。');
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const login = await loginWithPassword(qrPayload, {
        username: username.trim(),
        password,
        checkCode: checkCode.trim() || undefined,
      });
      await saveStoredToken(login.token);
      const claim = await claimPairing(qrPayload, login.token);
      navigation.replace('Chat', { qrPayload, claim, token: login.token });
    } catch (nextError) {
      setError(nextError instanceof Error ? nextError.message : '登录或配对失败。');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={sharedStyles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <View style={[sharedStyles.content, styles.content]}>
        <View style={[sharedStyles.panel, styles.form]}>
          <Text style={sharedStyles.title}>Locode 账号验证</Text>
          <Text style={[sharedStyles.subtitle, styles.description]}>
            只有与桌面端相同的账号才能接入当前 AI 对话。
          </Text>
          <TextInput
            style={sharedStyles.input}
            value={username}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder="账号"
            placeholderTextColor="#9b9288"
            onChangeText={setUsername}
          />
          <TextInput
            style={sharedStyles.input}
            value={password}
            secureTextEntry
            placeholder="密码"
            placeholderTextColor="#9b9288"
            onChangeText={setPassword}
          />
          <TextInput
            style={sharedStyles.input}
            value={checkCode}
            autoCapitalize="none"
            placeholder="验证码（如需要）"
            placeholderTextColor="#9b9288"
            onChangeText={setCheckCode}
          />
          {error && <Text style={sharedStyles.error}>{error}</Text>}
          <TouchableOpacity
            style={[sharedStyles.button, submitting ? styles.disabled : undefined]}
            disabled={submitting}
            onPress={() => void submit()}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={sharedStyles.buttonText}>登录并接入</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  content: {
    justifyContent: 'center',
  },
  form: {
    gap: 12,
  },
  description: {
    marginBottom: 4,
  },
  disabled: {
    backgroundColor: '#86a99a',
  },
});
