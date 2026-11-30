import { useEffect, useRef, useState } from 'react';
import { AccessibilityInfo, Animated, Pressable, StyleSheet, Text, View } from 'react-native';
import type { LoginMode } from '../api';
import { shellText } from '../i18n';

export function LoginModeSwitch({
  value,
  disabled,
  onChange,
}: {
  value: LoginMode;
  disabled: boolean;
  onChange: (mode: LoginMode) => void;
}) {
  const [width, setWidth] = useState(0);
  const position = useRef(new Animated.Value(value === 'ldap' ? 0 : 1)).current;
  const reduceMotion = useRef(false);

  useEffect(() => {
    let active = true;
    void AccessibilityInfo.isReduceMotionEnabled()
      .then((enabled) => {
        if (active) reduceMotion.current = enabled;
      })
      .catch(() => undefined);
    const subscription = AccessibilityInfo.addEventListener('reduceMotionChanged', (enabled) => {
      reduceMotion.current = enabled;
    });
    return () => {
      active = false;
      subscription.remove();
    };
  }, []);

  useEffect(() => {
    const target = value === 'ldap' ? 0 : 1;
    if (reduceMotion.current) {
      position.setValue(target);
      return;
    }
    const animation = Animated.spring(position, {
      toValue: target,
      damping: 24,
      stiffness: 320,
      mass: 0.8,
      useNativeDriver: true,
    });
    animation.start();
    return () => animation.stop();
  }, [position, value]);

  const segmentWidth = Math.max(0, (width - 10) / 2);
  return (
    <View
      testID="login-mode-switch"
      accessibilityRole="tablist"
      style={styles.bar}
      onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
    >
      {width > 0 ? (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.indicator,
            {
              width: segmentWidth,
              transform: [{ translateX: Animated.multiply(position, segmentWidth) }],
            },
          ]}
        />
      ) : null}
      {(['ldap', 'password'] as const).map((mode) => {
        const selected = value === mode;
        const label = shellText(mode === 'ldap' ? 'enterpriseLogin' : 'passwordLogin');
        return (
          <Pressable
            key={mode}
            testID={`login-mode-${mode}`}
            accessibilityRole="tab"
            accessibilityLabel={label}
            accessibilityState={{ selected, disabled }}
            disabled={disabled}
            onPress={() => onChange(mode)}
            style={({ pressed }) => [styles.segment, pressed && styles.pressed]}
          >
            <Text style={[styles.label, selected && styles.selected]}>{label}</Text>
          </Pressable>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    minHeight: 54,
    padding: 4,
    marginBottom: 20,
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    borderColor: '#E4E9F4',
    backgroundColor: '#F1F4FA',
  },
  indicator: {
    position: 'absolute',
    top: 4,
    bottom: 4,
    left: 4,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    borderWidth: 1,
    borderColor: '#FFFFFF',
    shadowColor: '#243E75',
    shadowOpacity: 0.13,
    shadowOffset: { width: 0, height: 3 },
    shadowRadius: 7,
    elevation: 2,
  },
  segment: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  label: {
    fontSize: 14,
    lineHeight: 20,
    fontWeight: '500',
    color: '#738096',
    includeFontPadding: false,
  },
  selected: { color: '#284BFA', fontWeight: '700' },
  pressed: { opacity: 0.7 },
});
