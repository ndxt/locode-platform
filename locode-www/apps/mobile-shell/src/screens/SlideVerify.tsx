import { useRef, useState } from 'react';
import { ActivityIndicator, Animated, PanResponder, StyleSheet, Text, View } from 'react-native';
import { shellText } from '../i18n';

const THUMB_SIZE = 46;
const TRACK_PADDING = 5;

export function SlideVerify({
  disabled,
  invalid = false,
  onVerified,
  signingIn = false,
}: {
  disabled?: boolean;
  signingIn?: boolean;
  invalid?: boolean;
  onVerified: () => Promise<void>;
}) {
  const [trackWidth, setTrackWidth] = useState(0);
  const offset = useRef(new Animated.Value(0)).current;
  const [status, setStatus] = useState<'idle' | 'checking' | 'passed'>('idle');
  const disabledRef = useRef(disabled);
  disabledRef.current = disabled;
  const maxRef = useRef(0);
  const statusRef = useRef(status);
  const onVerifiedRef = useRef(onVerified);
  statusRef.current = status;
  onVerifiedRef.current = onVerified;
  maxRef.current = Math.max(0, trackWidth - THUMB_SIZE - TRACK_PADDING * 2);

  async function complete() {
    if (disabledRef.current || statusRef.current !== 'idle') return;
    statusRef.current = 'checking';
    setStatus('checking');
    offset.setValue(maxRef.current);
    try {
      await onVerifiedRef.current();
      statusRef.current = 'passed';
      setStatus('passed');
    } catch {
      statusRef.current = 'idle';
      Animated.spring(offset, {
        toValue: 0,
        useNativeDriver: false,
        speed: 24,
        bounciness: 3,
      }).start();
      setStatus('idle');
    }
  }
  const completeRef = useRef(complete);
  completeRef.current = complete;

  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => statusRef.current === 'idle' && !disabledRef.current,
      onMoveShouldSetPanResponder: () => statusRef.current === 'idle' && !disabledRef.current,
      onPanResponderMove: (_event, gesture) => {
        const next = clamp(gesture.dx, maxRef.current);
        offset.setValue(next);
      },
      onPanResponderRelease: (_event, gesture) => {
        const next = clamp(gesture.dx, maxRef.current);
        if (maxRef.current > 0 && next >= maxRef.current - 12) {
          void completeRef.current();
          return;
        }
        Animated.spring(offset, {
          toValue: 0,
          useNativeDriver: false,
          speed: 24,
          bounciness: 3,
        }).start();
      },
      onPanResponderTerminate: () => {
        if (statusRef.current === 'idle')
          Animated.spring(offset, { toValue: 0, useNativeDriver: false }).start();
      },
    }),
  ).current;

  const label =
    status === 'passed'
      ? shellText('slidePassed')
      : status === 'checking'
        ? shellText(signingIn ? 'slidePassed' : 'slideChecking')
        : shellText('slideHint');

  return (
    <View
      testID="login-slide"
      accessible
      accessibilityRole="button"
      accessibilityActions={[{ name: 'activate' }]}
      onAccessibilityAction={() => void completeRef.current()}
      accessibilityLabel={shellText('slideHint')}
      accessibilityState={{ disabled: !!disabled, busy: status === 'checking' }}
      pointerEvents={disabled ? 'none' : 'auto'}
      style={[
        styles.track,
        invalid && styles.trackInvalid,
        status === 'passed' && styles.trackPassed,
      ]}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Animated.View
        pointerEvents="none"
        style={[styles.progress, { width: Animated.add(offset, THUMB_SIZE + TRACK_PADDING) }]}
      />
      <Text style={[styles.label, status === 'passed' && styles.labelPassed]}>{label}</Text>
      <Text style={styles.trailingChevron} pointerEvents="none">
        ›
      </Text>
      <Animated.View
        style={[styles.thumb, { transform: [{ translateX: offset }] }]}
        {...pan.panHandlers}
      >
        {status === 'checking' ? (
          <ActivityIndicator color="#FFFFFF" size="small" />
        ) : (
          <Text style={styles.thumbText}>{status === 'passed' ? '✓' : '→'}</Text>
        )}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  progress: {
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    borderRadius: 29,
    backgroundColor: '#DCE6FF',
  },
  track: {
    height: 58,
    marginTop: 18,
    justifyContent: 'center',
    overflow: 'hidden',
    borderWidth: 1,
    borderColor: '#C5D2F8',
    borderRadius: 29,
    backgroundColor: '#EEF2FF',
  },
  trackInvalid: {
    borderColor: '#DC2626',
  },
  trackPassed: {
    borderColor: '#93B4FA',
    backgroundColor: '#DCE6FF',
  },
  label: {
    paddingHorizontal: 58,
    textAlign: 'center',
    color: '#1D35B8',
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    includeFontPadding: false,
  },
  labelPassed: {
    color: '#1E3A8A',
  },
  trailingChevron: {
    position: 'absolute',
    right: 22,
    color: '#93A8E8',
    fontSize: 24,
    lineHeight: 26,
    fontWeight: '400',
    includeFontPadding: false,
  },
  thumb: {
    position: 'absolute',
    left: TRACK_PADDING,
    top: TRACK_PADDING,
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#2541E5',
    shadowColor: '#2541E5',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.28,
    shadowRadius: 8,
    elevation: 4,
  },
  thumbText: {
    color: '#FFFFFF',
    fontSize: 20,
    lineHeight: 24,
    fontWeight: '700',
    includeFontPadding: false,
  },
});

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}
