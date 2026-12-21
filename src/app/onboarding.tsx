import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { CreditCard, PackageCheck, ShoppingBag, Sparkles } from 'lucide-react-native';
import React, { useRef, useState } from 'react';
import {
  Dimensions,
  FlatList,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import Animated, { FadeInDown } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppDispatch } from '@/store/hooks';
import { ShopixoButton } from '@/components/buttons/ShopixoButton';
import { markOnboardingCompleted } from '@/features/auth/authSlice';
import { useThemeTokens } from '@/theme/ThemeProvider';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

const SLIDES = [
  {
    id: 'discover',
    badge: 'Curated Marketplace',
    title: 'Discover products from multiple categories',
    subtitle:
      'Browse electronics, fashion, groceries, appliances, beauty and trusted sellers across Nepal with verified reviews.',
    gradient: ['#00266B', '#0049C9'] as const,
    Icon: ShoppingBag,
  },
  {
    id: 'checkout',
    badge: 'Protected Checkout',
    title: 'Enjoy secure payments and easy checkout',
    subtitle:
      'Pay via eSewa, Khalti, Fonepay or Cash on Delivery with full server-verified shipping, taxes, and coupon savings.',
    gradient: ['#0038A8', '#0D9488'] as const,
    Icon: CreditCard,
  },
  {
    id: 'track',
    badge: 'Full Protection',
    title: 'Track your orders and receive deliveries conveniently',
    subtitle:
      'Follow real-time order updates, instant return & exchange requests, and customer support from checkout to doorstep.',
    gradient: ['#0F172A', '#0049C9'] as const,
    Icon: PackageCheck,
  },
];

export default function OnboardingScreen() {
  const { colors, radii } = useThemeTokens();
  const dispatch = useAppDispatch();
  const insets = useSafeAreaInsets();
  const listRef = useRef<FlatList<(typeof SLIDES)[number]>>(null);
  const [activeIndex, setActiveIndex] = useState(0);

  const finishOnboarding = () => {
    dispatch(markOnboardingCompleted());
    router.replace('/(tabs)');
  };

  const handleNext = () => {
    if (activeIndex < SLIDES.length - 1) {
      const next = activeIndex + 1;
      listRef.current?.scrollToIndex({ index: next, animated: true });
      setActiveIndex(next);
    } else {
      finishOnboarding();
    }
  };

  const onScrollEnd = (e: NativeSyntheticEvent<NativeScrollEvent>) => {
    const idx = Math.round(e.nativeEvent.contentOffset.x / SCREEN_WIDTH);
    setActiveIndex(idx);
  };

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <View style={styles.brandRow}>
          <Sparkles size={16} color={colors.primary} />
          <Text style={[styles.brandName, { color: colors.text }]}>Samik</Text>
        </View>
        <Pressable onPress={finishOnboarding} hitSlop={10}>
          <Text style={[styles.skipText, { color: colors.textSecondary }]}>Skip</Text>
        </Pressable>
      </View>

      <FlatList
        ref={listRef}
        data={SLIDES}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        onMomentumScrollEnd={onScrollEnd}
        getItemLayout={(_data, index) => ({
          length: SCREEN_WIDTH,
          offset: SCREEN_WIDTH * index,
          index,
        })}
        initialNumToRender={1}
        maxToRenderPerBatch={2}
        windowSize={3}
        renderItem={({ item }) => {
          const Icon = item.Icon;
          return (
            <View style={[styles.slide, { width: SCREEN_WIDTH }]}>
              <LinearGradient
                colors={item.gradient}
                style={[styles.illustrationCard, { borderRadius: radii.xl }]}
              >
                <View style={styles.circleDecorOne} />
                <View style={styles.circleDecorTwo} />
                <View style={styles.iconCircle}>
                  <Icon size={64} color="#0049C9" strokeWidth={1.8} />
                </View>
                <View style={styles.badgePill}>
                  <Text style={styles.badgeText}>{item.badge}</Text>
                </View>
              </LinearGradient>

              <Animated.View entering={FadeInDown.duration(300)} style={styles.copyBox}>
                <Text style={[styles.title, { color: colors.text }]}>{item.title}</Text>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                  {item.subtitle}
                </Text>
              </Animated.View>
            </View>
          );
        }}
      />

      <View style={[styles.footer, { paddingBottom: Math.max(insets.bottom, 22) }]}>
        <View style={styles.dotsRow}>
          {SLIDES.map((s, idx) => {
            const active = idx === activeIndex;
            return (
              <View
                key={s.id}
                style={[
                  styles.dot,
                  {
                    width: active ? 26 : 8,
                    backgroundColor: active ? colors.primary : colors.borderStrong,
                  },
                ]}
              />
            );
          })}
        </View>

        <ShopixoButton
          title={activeIndex === SLIDES.length - 1 ? 'Get Started' : 'Next'}
          size="lg"
          fullWidth
          onPress={handleNext}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 22,
    paddingBottom: 8,
  },
  brandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  brandName: {
    fontSize: 16,
    fontWeight: '900',
    letterSpacing: 1.5,
  },
  skipText: {
    fontSize: 14,
    fontWeight: '700',
  },
  slide: {
    paddingHorizontal: 22,
    justifyContent: 'center',
    gap: 28,
  },
  illustrationCard: {
    height: 290,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    gap: 18,
  },
  circleDecorOne: {
    position: 'absolute',
    width: 220,
    height: 220,
    borderRadius: 110,
    backgroundColor: 'rgba(255,255,255,0.08)',
    top: -60,
    right: -40,
  },
  circleDecorTwo: {
    position: 'absolute',
    width: 170,
    height: 170,
    borderRadius: 85,
    backgroundColor: 'rgba(255, 234, 5, 0.14)',
    bottom: -40,
    left: -30,
  },
  iconCircle: {
    width: 122,
    height: 122,
    borderRadius: 61,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.16,
    shadowRadius: 14,
    elevation: 8,
  },
  badgePill: {
    backgroundColor: '#FFEA05',
    paddingHorizontal: 14,
    paddingVertical: 5,
    borderRadius: 999,
  },
  badgeText: {
    color: '#00266B',
    fontSize: 12,
    fontWeight: '800',
  },
  copyBox: {
    gap: 10,
    paddingHorizontal: 4,
  },
  title: {
    fontSize: 25,
    fontWeight: '800',
    lineHeight: 32,
    letterSpacing: -0.4,
  },
  subtitle: {
    fontSize: 14.5,
    lineHeight: 22,
  },
  footer: {
    paddingHorizontal: 22,
    gap: 20,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
  },
  dot: {
    height: 8,
    borderRadius: 99,
  },
});
