import { useEffect, useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { MOBILE_SHELL_LOGIN_SOURCE } from '../auto-login';
import { beginSlide, loadLoginConfig, loginWithPassword } from '../api';
import { displayShellMessage, shellError, shellText, ShellUiError } from '../i18n';
import { useShellSession } from '../session';
import { saveAutoLoginCredential, saveStoredToken } from '../storage';
import { sharedStyles } from '../styles';
import type { RootStackParamList } from '../types';
import { Field } from './SettingsScreen';
import { SlideVerify } from './SlideVerify';

export function LoginScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Login'>) {
  useCurrentLocale();
  const { settings, setToken } = useShellSession();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [checkCode, setCheckCode] = useState('');
  const [captchaEnabled, setCaptchaEnabled] = useState(true);
  const [sessionToken, setSessionToken] = useState<string | undefined>();
  const [configReady, setConfigReady] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [slideAttempt, setSlideAttempt] = useState(0);

  useEffect(() => {
    if (!settings) {
      navigation.replace('Settings');
      return;
    }
    let active = true;
    void loadLoginConfig(settings.apiBaseUrl)
      .then((config) => {
        if (active) setCaptchaEnabled(config.captchaEnabled);
      })
      .catch((nextError: unknown) => {
        if (active) setError(displayShellMessage(shellError(nextError, 'captchaFailed')));
      })
      .finally(() => {
        if (active) setConfigReady(true);
      });
    return () => {
      active = false;
    };
  }, [navigation, settings]);

  function resetSlide() {
    setCheckCode('');
    setSessionToken(undefined);
    setSlideAttempt((current) => current + 1);
  }

  async function submit() {
    if (!settings) return;
    if (!username.trim() || !password) {
      setError(shellText('accountRequired'));
      return;
    }
    if (captchaEnabled && !checkCode.trim()) {
      setError(shellText('captchaRequired'));
      return;
    }
    setSubmitting(true);
    setError('');
    try {
      const login = await loginWithPassword(
        settings.apiBaseUrl,
        {
          username: username.trim(),
          password,
          ...(checkCode.trim() ? { checkCode: checkCode.trim() } : {}),
        },
        sessionToken,
      );
      await saveStoredToken(login.token);
      await saveAutoLoginCredential({
        userCode: login.userCode,
        accessToken: login.token,
        loginSource: MOBILE_SHELL_LOGIN_SOURCE,
      });
      setToken(login.token);
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Shell' }] }));
    } catch (nextError) {
      setError(displayShellMessage(shellError(nextError, 'loginFailed')));
      if (captchaEnabled) resetSlide();
      if (nextError instanceof ShellUiError && nextError.authRequired) setSessionToken(undefined);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={sharedStyles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={sharedStyles.scroll} keyboardShouldPersistTaps="handled">
        <View style={sharedStyles.panel}>
          <Field
            label={shellText('account')}
            value={username}
            placeholder={shellText('account')}
            onChangeText={setUsername}
            autoCapitalize="none"
          />
          <Field
            label={shellText('password')}
            value={password}
            placeholder={shellText('password')}
            onChangeText={setPassword}
            autoCapitalize="none"
            secureTextEntry
          />
          {captchaEnabled ? (
            <SlideVerify
              key={slideAttempt}
              disabled={submitting}
              onVerified={async () => {
                if (!settings) return;
                try {
                  const slide = await beginSlide(settings.apiBaseUrl, sessionToken);
                  setCheckCode(slide.checkCode);
                  setSessionToken(slide.sessionToken);
                  setError('');
                } catch (nextError) {
                  setError(displayShellMessage(shellError(nextError, 'captchaFailed')));
                  throw nextError;
                }
              }}
            />
          ) : null}
          {error ? <Text style={sharedStyles.error}>{error}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            style={sharedStyles.button}
            disabled={submitting || !configReady || (captchaEnabled && !checkCode)}
            onPress={() => void submit()}
          >
            <Text style={sharedStyles.buttonText}>{shellText('signIn')}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            accessibilityRole="button"
            style={sharedStyles.textButton}
            onPress={() => navigation.navigate('Settings')}
          >
            <Text style={sharedStyles.textButtonLabel}>{shellText('changeServer')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}
