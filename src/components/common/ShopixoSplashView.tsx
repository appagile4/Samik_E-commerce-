import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import React, { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  Easing,
  FadeOut,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useThemeTokens } from '@/theme/ThemeProvider';

export function ShopixoSplashView({ visible }: { visible: boolean }) {
  const { reducedMotion } = useThemeTokens();
  const logoScale = useSharedValue(0.84);
  const pulse = useSharedValue(1);

  useEffect(() => {
    if (reducedMotion) {
      logoScale.set(1);
      return;
    }
    logoScale.set(withSpring(1, { damping: 14, stiffness: 180 }));
    pulse.set(
      withRepeat(
        withTiming(1.14, { duration: 1000, easing: Easing.inOut(Easing.ease) }),
        -1,
        true,
      ),
    );
  }, [logoScale, pulse, reducedMotion]);

  const logoAnim = useAnimatedStyle(() => ({
    transform: [{ scale: logoScale.value }],
  }));

  const ringAnim = useAnimatedStyle(() => ({
    transform: [{ scale: pulse.value }],
  }));

  if (!visible) return null;

  return (
    <Animated.View exiting={FadeOut.duration(260)} style={styles.overlay}>
      <LinearGradient colors={['#00266B', '#0049C9', '#1D6FF2']} style={styles.gradient}>
        <View style={styles.center}>
          <Animated.View style={[styles.glowRing, ringAnim]} />
          <Animated.View style={[styles.logoBox, logoAnim]}>
            <Image
              source={require('@/assets/images/shopixo-icon.png')}
              style={styles.logo}
              contentFit="contain"
            />
          </Animated.View>
          <Text style={styles.brand}>SAMIK_APP</Text>
          <Text style={styles.tagline}>Smart Shopping Across Nepal</Text>
        </View>
      </LinearGradient>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  overlay: {
    ...StyleSheet.absoluteFill,
    zIndex: 10000,
  },
  gradient: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  center: {
    alignItems: 'center',
    gap: 12,
  },
  glowRing: {
    position: 'absolute',
    top: -16,
    width: 132,
    height: 132,
    borderRadius: 66,
    backgroundColor: 'rgba(255, 234, 5, 0.16)',
  },
  logoBox: {
    width: 98,
    height: 98,
    borderRadius: 28,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.2,
    shadowRadius: 16,
    elevation: 8,
  },
  logo: {
    width: 66,
    height: 66,
  },
  brand: {
    color: '#FFFFFF',
    fontSize: 28,
    fontWeight: '900',
    letterSpacing: 3,
    marginTop: 6,
  },
  tagline: {
    color: 'rgba(255,255,255,0.84)',
    fontSize: 13,
    fontWeight: '600',
  },
});
