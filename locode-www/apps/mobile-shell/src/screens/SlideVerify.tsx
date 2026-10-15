import { useRef, useState } from 'react';
import { ActivityIndicator, PanResponder, Text, View } from 'react-native';
import { shellText } from '../i18n';
import { colors, sharedStyles } from '../styles';

const THUMB_SIZE = 44;

export function SlideVerify({
  disabled,
  onVerified,
}: {
  disabled?: boolean;
  onVerified: () => Promise<void>;
}) {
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
      accessibilityRole="adjustable"
      accessibilityLabel={shellText('slideHint')}
      style={sharedStyles.slideTrack}
      onLayout={(event) => setTrackWidth(event.nativeEvent.layout.width)}
    >
      <Text style={sharedStyles.slideLabel}>{label}</Text>
      <View
        style={[sharedStyles.slideThumb, { transform: [{ translateX: offset }] }]}
        {...pan.panHandlers}
      >
        {status === 'checking' ? (
          <ActivityIndicator color={colors.primary} />
        ) : (
          <Text style={sharedStyles.slideThumbText}>{status === 'passed' ? '✓' : '›'}</Text>
        )}
      </View>
    </View>
  );
}

function clamp(value: number, max: number): number {
  return Math.min(max, Math.max(0, value));
}
