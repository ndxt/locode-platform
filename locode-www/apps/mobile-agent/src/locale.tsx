import React from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_LOCALE,
  changeLanguage,
  isSupportedLocale,
  useCurrentLocale,
  type SupportedLocale,
} from '@shenbi/i18n/core';
import { mobileText } from './i18n';

const MOBILE_LOCALE_KEY = 'locode.mobileAgent.locale';

export async function bootstrapMobileLocale(): Promise<void> {
  let saved: string | null = null;
  try {
    saved = await SecureStore.getItemAsync(MOBILE_LOCALE_KEY);
  } catch {
    // The interface is still usable if the device cannot read secure preferences.
  }
  await changeLanguage(isSupportedLocale(saved) ? saved : DEFAULT_LOCALE);
}

async function selectMobileLocale(locale: SupportedLocale): Promise<void> {
  await changeLanguage(locale);
  try {
    await SecureStore.setItemAsync(MOBILE_LOCALE_KEY, locale);
  } catch {
    // Keep the selected language for this session when device storage is unavailable.
  }
}

export function MobileLanguageSelector() {
  const locale = useCurrentLocale();
  return (
    <View style={styles.languages} accessibilityLabel={mobileText('interfaceLanguage')}>
      {(['zh-CN', 'en-US'] as const).map((value) => (
        <TouchableOpacity
          key={value}
          accessibilityRole="button"
          accessibilityState={{ selected: locale === value }}
          onPress={() => void selectMobileLocale(value)}
          style={styles.button}
        >
          <Text style={[styles.label, locale === value && styles.selected]}>
            {value === 'zh-CN' ? '中文' : 'English'}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  languages: { flexDirection: 'row', gap: 4 },
  button: { paddingHorizontal: 3, paddingVertical: 8 },
  label: { color: '#756b61', fontSize: 12 },
  selected: { color: '#28614b', fontWeight: '700' },
});
