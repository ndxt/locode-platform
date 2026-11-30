import { useMemo } from 'react';
import { Pressable, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import * as SecureStore from 'expo-secure-store';
import {
  DEFAULT_LOCALE,
  changeLanguage,
  isSupportedLocale,
  useCurrentLocale,
  type SupportedLocale,
} from '@shenbi/i18n/core';
import { shellText } from './i18n';
import { useShellColors } from './styles';

const MOBILE_LOCALE_KEY = 'locode.mobileShell.locale';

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

export function MobileLanguageSelector({ variant = 'text' }: { variant?: 'text' | 'segmented' }) {
  const locale = useCurrentLocale();
  if (variant === 'segmented') return <SegmentedLanguages locale={locale} />;
  return <TextLanguages locale={locale} />;
}

function TextLanguages({ locale }: { locale: string }) {
  return (
    <View style={textStyles.languages} accessibilityLabel={shellText('interfaceLanguage')}>
      {(['zh-CN', 'en-US'] as const).map((value) => (
        <TouchableOpacity
          key={value}
          accessibilityRole="button"
          accessibilityState={{ selected: locale === value }}
          onPress={() => void selectMobileLocale(value)}
          style={textStyles.button}
        >
          <Text style={[textStyles.label, locale === value && textStyles.selected]}>
            {value === 'zh-CN' ? '中文' : 'English'}
          </Text>
        </TouchableOpacity>
      ))}
    </View>
  );
}

function SegmentedLanguages({ locale }: { locale: string }) {
  const palette = useShellColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        bar: {
          minHeight: 48,
          flexDirection: 'row',
          alignItems: 'center',
          padding: 4,
          borderRadius: 24,
          backgroundColor: palette.surfaceContainerHigh,
        },
        segment: {
          minWidth: 48,
          minHeight: 40,
          paddingHorizontal: 12,
          borderRadius: 20,
          alignItems: 'center',
          justifyContent: 'center',
        },
        segmentOn: {
          backgroundColor: palette.primaryContainer,
        },
        label: {
          color: palette.onSurfaceVariant,
          fontSize: 14,
          lineHeight: 20,
          fontWeight: '500',
          includeFontPadding: false,
        },
        labelOn: {
          color: palette.onPrimaryContainer,
        },
      }),
    [palette],
  );

  return (
    <View style={styles.bar} accessibilityLabel={shellText('interfaceLanguage')}>
      {(['zh-CN', 'en-US'] as const).map((value) => {
        const selected = locale === value;
        return (
          <Pressable
            key={value}
            accessibilityRole="button"
            accessibilityState={{ selected }}
            hitSlop={{ top: 4, bottom: 4 }}
            onPress={() => void selectMobileLocale(value)}
            style={[styles.segment, selected && styles.segmentOn]}
          >
            <Text style={[styles.label, selected && styles.labelOn]}>
              {value === 'zh-CN' ? '中文' : 'EN'}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const textStyles = StyleSheet.create({
  languages: { flexDirection: 'row', gap: 4 },
  button: { paddingHorizontal: 3, paddingVertical: 8 },
  label: { color: '#687080', fontSize: 12 },
  selected: { color: '#284BFA', fontWeight: '700' },
});
