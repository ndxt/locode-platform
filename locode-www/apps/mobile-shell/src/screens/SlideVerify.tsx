import { useMemo, useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, StyleSheet, Text, View } from 'react-native';
import { shellText } from '../i18n';
import { useShellColors } from '../styles';

const THUMB_SIZE = 48;

export function SlideVerify({
  disabled,
  invalid = false,
  onVerified,
}: {
  disabled?: boolean;
  invalid?: boolean;
  onVerified: () => Promise<void>;
}) {
  const palette = useShellColors();
  const styles = useMemo(
    () =>
      StyleSheet.create({
        track: {
          height: 56,
          marginTop: 16,
          justifyContent: 'center',
          overflow: 'hidden',
          borderWidth: 1,
          borderColor: palette.outlineVariant,
          borderRadius: 28,
          backgroundColor: palette.surfaceContainerHigh,
        },
        trackInvalid: {
          borderColor: palette.error,
        },
        trackPassed: {
          borderColor: palette.primaryContainer,
          backgroundColor: palette.primaryContainer,
        },
        label: {
          paddingHorizontal: 56,
          textAlign: 'center',
          color: palette.onSurfaceVariant,
          fontSize: 14,
          lineHeight: 20,
        },
        labelPassed: {
          color: palette.onPrimaryContainer,
        },
        thumb: {
          position: 'absolute',
          left: 0,
          top: 4,
          width: THUMB_SIZE,
          height: THUMB_SIZE,
          borderRadius: 24,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: palette.primary,
        },
        thumbText: {
          color: palette.onPrimary,
          fontSize: 22,
          lineHeight: 26,
          fontWeight: '500',
          includeFontPadding: false,
        },
      }),
    [palette],
  );
  const [trackWidth, setTrackWidth] = useState(0);
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState<'idle' | 'checking' | 'passed'>('idle');
  const maxRef = useRef(0);
  const statusRef = useRef(status);
  const onVerifiedRef = useRef(onVerified);
  statusRef.current = status;
  onVerifiedRef.current = onVerified;
  maxRef.current = Math.max(0, trackWidth - THUMB_SIZE);

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => statusRef.current === 'idle' && !disabled,
      onMoveShouldSetPanResponder: () => statusRef.current === 'idle' && !disabled,
      onPanResponderMove: (_event, gesture) => {
        const next = clamp(gesture.dx, maxRef.current);
        setOffset(next);
      },
      onPanResponderRelease: (_event, gesture) => {
        const next = clamp(gesture.dx, maxRef.current);
        if (maxRef.current > 0 && next >= maxRef.current - 6) {
          setOffset(maxRef.current);
          statusRef.current = 'checking';
          setStatus('checking');
          void onVerifiedRef.current().then(
            () => {
              statusRef.current = 'passed';
              setStatus('passed');
            },
            () => {
              statusRef.current = 'idle';
              setOffset(0);
              setStatus('idle');
            },
          );
          return;
        }
        setOffset(0);
      },
      onPanResponderTerminate: () => {
        if (statusRef.current === 'idle') setOffset(0);
      },
    }),
  ).current;

  const label =
    status === 'passed'
      ? shellText('slidePassed')
      : status === 'checking'
        ? shellText('loading')
        : shellText('slideHint');

  return (
    <View
      testID="login-slide"
      accessibilityRole="adjustable"
      accessibilityLabel={shellText('slideHint')}
      accessibilityState={{ disabled: !!disabled }}
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[
        styles.track,
        invalid && styles.trackInvalid,
        status === 'passed' && styles.trackPassed,
      ]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Text style={[styles.label, status === 'passed' && styles.labelPassed]}>{label}</Text>
      <View style={[styles.thumb, { transform: [{ translateX: offset }] }]} {...pan.panHandlers}>
        {status === 'checking' ? (
          <ActivityIndicator color={palette.onPrimary} />
        ) : (
          <Text style={styles.thumbText}>{status === 'passed' ? '✓' : '›'}</Text>
        )}
      </View>
    </View>
  );
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}
