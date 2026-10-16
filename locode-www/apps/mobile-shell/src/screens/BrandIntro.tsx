import { useEffect, useRef } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Dimensions,
  Easing,
  Image,
  StyleSheet,
  View,
} from 'react-native';
import backdrop from '../../assets/splash-backdrop.png';
import logoMark from '../../assets/logo-mark.png';
import wordmark from '../../assets/splash-wordmark.png';

const ENTER_MS = 1120;
const FADE_MS = 240;
const STAGE_TOP = Math.round(Dimensions.get('window').height * 0.24);

type BrandIntroProps = {
  release: boolean;
  onDone: () => void;
};

export function BrandIntro({ release, onDone }: BrandIntroProps) {
  const logoOpacity = useRef(new Animated.Value(0.55)).current;
  const logoScale = useRef(new Animated.Value(0.94)).current;
  const wordOpacity = useRef(new Animated.Value(0)).current;
  const wordShift = useRef(new Animated.Value(10)).current;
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
        wordOpacity.setValue(1);
        wordShift.setValue(0);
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
        Animated.timing(wordOpacity, {
          toValue: 1,
          duration: 480,
          delay: 280,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: true,
        }),
        Animated.timing(wordShift, {
          toValue: 0,
          duration: 480,
          delay: 280,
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
  }, [logoOpacity, logoScale, veil, wordOpacity, wordShift]);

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
      <Image source={backdrop} resizeMode="cover" style={styles.backdrop} />
      <View style={styles.stage}>
        <Animated.Image
          accessibilityLabel="Locode"
          accessibilityRole="image"
          resizeMode="contain"
          source={logoMark}
          style={[styles.logo, { opacity: logoOpacity, transform: [{ scale: logoScale }] }]}
        />
        <Animated.Image
          accessibilityLabel="Locode"
          resizeMode="contain"
          source={wordmark}
          style={[styles.word, { opacity: wordOpacity, transform: [{ translateY: wordShift }] }]}
        />
      </View>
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
    backgroundColor: '#0B0B0B',
  },
  backdrop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    width: '100%',
    height: '100%',
  },
  stage: {
    position: 'absolute',
    top: STAGE_TOP,
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  logo: {
    width: 220,
    height: 220,
  },
  word: {
    width: 280,
    height: 132,
    marginTop: 6,
  },
});
