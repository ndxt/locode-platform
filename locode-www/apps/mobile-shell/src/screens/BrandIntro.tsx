import { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, Image, StyleSheet, Text } from 'react-native';
import logoMark from '../../assets/locode-l-mark.png';

const ENTER_MS = 1120;
const FADE_MS = 240;

type BrandIntroProps = {
  release: boolean;
  onDone: () => void;
};

export function BrandIntro({ release, onDone }: BrandIntroProps) {
  const logoOpacity = useRef(new Animated.Value(0.55)).current;
  const logoScale = useRef(new Animated.Value(0.94)).current;
  const veil = useRef(new Animated.Value(1)).current;
  const releaseRef = useRef(release);
  const onDoneRef = useRef(onDone);
  const settledRef = useRef(false);
  const fadingRef = useRef(false);

  releaseRef.current = release;
  onDoneRef.current = onDone;

  useEffect(() => {
    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const fadeOut = () => {
      if (cancelled || fadingRef.current) {
        return;
      }
      fadingRef.current = true;
      Animated.timing(veil, {
        toValue: 0,
        duration: FADE_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start(({ finished }) => {
        if (finished && !cancelled) {
          onDoneRef.current();
        }
      });
    };

    const settle = () => {
      if (cancelled) {
        return;
      }
      settledRef.current = true;
      if (releaseRef.current) {
        fadeOut();
      }
    };

    const play = (reduceMotion: boolean) => {
      if (reduceMotion) {
        logoOpacity.setValue(1);
        logoScale.setValue(1);
        timer = setTimeout(settle, 240);
        return;
      }
      Animated.parallel([
        Animated.timing(logoOpacity, {
          toValue: 1,
          duration: 520,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(logoScale, {
          toValue: 1,
          duration: 680,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
      ]).start();
      timer = setTimeout(settle, ENTER_MS);
    };

    AccessibilityInfo.isReduceMotionEnabled()
      .then((reduceMotion) => {
        if (!cancelled) {
          play(reduceMotion);
        }
      })
      .catch(() => {
        if (!cancelled) {
          play(false);
        }
      });

    return () => {
      cancelled = true;
      if (timer) {
        clearTimeout(timer);
      }
    };
  }, [logoOpacity, logoScale, veil]);

  useEffect(() => {
    if (!release || !settledRef.current || fadingRef.current) {
      return;
    }
    fadingRef.current = true;
    Animated.timing(veil, {
      toValue: 0,
      duration: FADE_MS,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start(({ finished }) => {
      if (finished) {
        onDoneRef.current();
      }
    });
  }, [release, veil]);

  return (
    <Animated.View pointerEvents="auto" style={[styles.root, { opacity: veil }]}>
      <Animated.View
        style={[styles.stage, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
      >
        <Image
          accessibilityLabel="Locode"
          accessibilityRole="image"
          resizeMode="contain"
          source={logoMark}
          style={styles.logo}
        />
        <Text accessibilityRole="header" style={styles.word}>
          Locode
        </Text>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  root: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    zIndex: 20,
    elevation: 20,
    backgroundColor: '#F5F7FF',
  },
  stage: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 64,
  },
  logo: { width: 104, height: 104 },
  word: {
    color: '#111522',
    fontSize: 42,
    lineHeight: 52,
    fontWeight: '700',
    letterSpacing: -1.5,
    marginTop: 20,
  },
});
