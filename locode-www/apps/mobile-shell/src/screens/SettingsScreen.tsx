import { useState } from 'react';
import {
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import { displayShellMessage, shellError, shellText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { defaultShellSettings, parseShellSettings } from '../settings';
import { useShellSession } from '../session';
import { clearNativeImSessions } from '../im/lifecycle';
import {
  clearAutoLoginCredential,
  clearStoredToken,
  clearStoredLoginMeta,
  saveStoredSettings,
} from '../storage';
import { sharedStyles } from '../styles';
import type { RootStackParamList } from '../types';

export function SettingsScreen({
  navigation,
}: NativeStackScreenProps<RootStackParamList, 'Settings'>) {
  useCurrentLocale();
  const { settings, setSettings, setToken } = useShellSession();
  const [apiBaseUrl, setApiBaseUrl] = useState(
    settings?.apiBaseUrl ?? defaultShellSettings.apiBaseUrl,
  );
  const [h5BaseUrl, setH5BaseUrl] = useState(settings?.h5BaseUrl ?? defaultShellSettings.h5BaseUrl);
  const [applicationId, setApplicationId] = useState(
    settings?.applicationId ?? defaultShellSettings.applicationId,
  );
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  async function save() {
    const parsed = parseShellSettings({
      apiBaseUrl,
      h5BaseUrl,
      applicationId,
      entryPageId:
        applicationId.trim() === settings?.applicationId ? settings.entryPageId : undefined,
    });
    if (!parsed.ok) {
      setError(shellText(parsed.key));
      return;
    }
    setSaving(true);
    setError('');
    try {
      await saveStoredSettings(parsed.settings);
      await clearStoredToken();
      await clearStoredLoginMeta();
      await clearAutoLoginCredential();

      clearNativeImSessions();
      setSettings(parsed.settings);
      setToken(null);
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Login' }] }));
    } catch (nextError) {
      setError(displayShellMessage(shellError(nextError, 'saveFailed')));
    } finally {
      setSaving(false);
    }
  }

  return (
    <KeyboardAvoidingView
      style={sharedStyles.screen}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={sharedStyles.scroll} keyboardShouldPersistTaps="handled">
        <View style={sharedStyles.panel}>
          <Text style={sharedStyles.subtitle}>{shellText('serverSettingsHelp')}</Text>
          <Field
            label={shellText('apiBaseUrl')}
            value={apiBaseUrl}
            placeholder={shellText('apiBaseUrlPlaceholder')}
            onChangeText={setApiBaseUrl}
            autoCapitalize="none"
          />
          <Field
            label={shellText('h5BaseUrl')}
            value={h5BaseUrl}
            placeholder={shellText('h5BaseUrlPlaceholder')}
            onChangeText={setH5BaseUrl}
            autoCapitalize="none"
          />
          <Field
            label={shellText('applicationId')}
            value={applicationId}
            placeholder={shellText('applicationIdPlaceholder')}
            onChangeText={setApplicationId}
            autoCapitalize="none"
          />
          {error ? <Text style={sharedStyles.error}>{error}</Text> : null}
          <TouchableOpacity
            accessibilityRole="button"
            style={sharedStyles.button}
            disabled={saving}
            onPress={() => void save()}
          >
            <Text style={sharedStyles.buttonText}>{shellText('save')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({
  label,
  value,
  placeholder,
  onChangeText,
  autoCapitalize,
  secureTextEntry,
}: {
  label: string;
  value: string;
  placeholder: string;
  onChangeText: (value: string) => void;
  autoCapitalize?: 'none' | 'sentences';
  secureTextEntry?: boolean;
}) {
  return (
    <View>
      <Text style={sharedStyles.fieldLabel}>{label}</Text>
      <TextInput
        style={sharedStyles.input}
        value={value}
        placeholder={placeholder}
        placeholderTextColor="#9b9288"
        autoCapitalize={autoCapitalize}
        autoCorrect={false}
        secureTextEntry={secureTextEntry}
        onChangeText={onChangeText}
      />
    </View>
  );
}

export { Field };
