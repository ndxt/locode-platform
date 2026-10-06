import { mobileText, mobileError, displayMobileMessage, type MobileMessage } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n/core';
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
  useCurrentLocale();
  const { qrPayload } = route.params;
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [checkCode, setCheckCode] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | MobileMessage>('');

  async function submit() {
    if (!username.trim() || !password) {
      setError({ key: 'accountRequired' });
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
      setError(mobileError(nextError, 'loginFailed'));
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
          <Text style={sharedStyles.title}>{mobileText('accountVerification')}</Text>
          <Text style={[sharedStyles.subtitle, styles.description]}>
            {mobileText('sameAccountRequired')}
          </Text>
          <TextInput
            style={sharedStyles.input}
            value={username}
            autoCapitalize="none"
            autoCorrect={false}
            placeholder={mobileText('account')}
            placeholderTextColor="#9b9288"
            onChangeText={setUsername}
          />
          <TextInput
            style={sharedStyles.input}
            value={password}
            secureTextEntry
            placeholder={mobileText('password')}
            placeholderTextColor="#9b9288"
            onChangeText={setPassword}
          />
          <TextInput
            style={sharedStyles.input}
            value={checkCode}
            autoCapitalize="none"
            placeholder={mobileText('verificationCode')}
            placeholderTextColor="#9b9288"
            onChangeText={setCheckCode}
          />
          {error && <Text style={sharedStyles.error}>{displayMobileMessage(error)}</Text>}
          <TouchableOpacity
            style={[sharedStyles.button, submitting ? styles.disabled : undefined]}
            disabled={submitting}
            onPress={() => void submit()}
          >
            {submitting ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text style={sharedStyles.buttonText}>{mobileText('signIn')}</Text>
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
