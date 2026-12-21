import * as Haptics from 'expo-haptics';
import {
  Grid2x2,
  Home,
  ShoppingCart,
  Tag,
  User,
} from 'lucide-react-native';
import React, { useEffect } from 'react';
import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAppSelector } from '@/store/hooks';
import { selectIsAuthenticated } from '@/features/auth/authSelectors';
import { flattenCartItems, useGetCartQuery } from '@/features/cart/cartApi';
import { useThemeTokens } from '@/theme/ThemeProvider';

export interface ShopixoTabBarProps {
  state: {
    index: number;
    routes: { key: string; name: string }[];
  };
  emitter: {
    emit(options: {
      type: 'tabPress' | 'tabLongPress';
      target?: string;
      canPreventDefault?: boolean;
    }): unknown;
  };
  navigateToTab: (routeKey: string) => void;
}

const TAB_CONFIG: Record<
  string,
  { label: string; Icon: typeof Home; fillOnFocus?: boolean }
> = {
  index: { label: 'Home', Icon: Home, fillOnFocus: true },
  categories: { label: 'Categories', Icon: Grid2x2, fillOnFocus: true },
  deals: { label: 'Deals', Icon: Tag, fillOnFocus: true },
  cart: { label: 'Cart', Icon: ShoppingCart, fillOnFocus: true },
  account: { label: 'Profile', Icon: User },
};

function TabBarButton({
  routeName,
  focused,
  badgeCount,
  onPress,
  onLongPress,
}: {
  routeName: string;
  focused: boolean;
  badgeCount?: number;
  onPress: () => void;
  onLongPress: () => void;
}) {
  const { colors, reducedMotion } = useThemeTokens();
  const cfg = TAB_CONFIG[routeName] ?? { label: routeName, Icon: Home };
  const Icon = cfg.Icon;

  const iconScale = useSharedValue(focused ? 1.06 : 1);

  useEffect(() => {
    const targetScale = focused ? 1.06 : 1;
    iconScale.set(
      reducedMotion
        ? targetScale
        : withSpring(targetScale, { damping: 16, stiffness: 260 }),
    );
  }, [focused, reducedMotion, iconScale]);

  const iconScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: iconScale.value }],
  }));

  return (
    <Pressable
      onPress={() => {
        if (Platform.OS !== 'web') {
          void Haptics.selectionAsync();
        }
        onPress();
      }}
      onLongPress={onLongPress}
      accessibilityRole="tab"
      accessibilityState={{ selected: focused }}
      style={styles.tabItem}
    >
      <Animated.View style={[styles.iconSlot, iconScaleStyle]}>
        <Icon
          size={21}
          color={focused ? colors.primary : colors.textMuted}
          fill={focused && cfg.fillOnFocus ? colors.primary : 'transparent'}
          strokeWidth={focused ? 2.1 : 1.75}
        />
        {badgeCount && badgeCount > 0 ? (
          <View style={[styles.badge, { backgroundColor: colors.primary, borderColor: colors.tabBarBg }]}>
            <Text style={styles.badgeText}>{badgeCount > 9 ? '9+' : badgeCount}</Text>
          </View>
        ) : null}
      </Animated.View>
      <Text
        style={[
          styles.label,
          {
            color: focused ? colors.primary : colors.textMuted,
            fontWeight: focused ? '700' : '500',
          },
        ]}
        numberOfLines={1}
      >
        {cfg.label}
      </Text>
    </Pressable>
  );
}

export function ShopixoTabBar({ state, emitter, navigateToTab }: ShopixoTabBarProps) {
  const { colors } = useThemeTokens();
  const insets = useSafeAreaInsets();
  const isAuthenticated = useAppSelector(selectIsAuthenticated);
  const { cartCount } = useGetCartQuery(undefined, {
    skip: !isAuthenticated,
    selectFromResult: ({ data }) => ({
      cartCount: flattenCartItems(data).reduce((sum, item) => sum + item.quantity, 0),
    }),
  });

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.tabBarBg,
          borderTopColor: colors.tabBarBorder,
          paddingBottom: Math.max(insets.bottom, 8),
        },
      ]}
    >
      {state.routes.map((route, index) => {
        const focused = state.index === index;
        const onPress = () => {
          const event = emitter.emit({
            type: 'tabPress',
            target: route.key,
            canPreventDefault: true,
          }) as { defaultPrevented?: boolean } | undefined;
          if (!focused && !event?.defaultPrevented) {
            navigateToTab(route.key);
          }
        };
        const onLongPress = () => {
          emitter.emit({
            type: 'tabLongPress',
            target: route.key,
          });
        };

        return (
          <TabBarButton
            key={route.key}
            routeName={route.name}
            focused={focused}
            badgeCount={route.name === 'cart' ? cartCount : undefined}
            onPress={onPress}
            onLongPress={onLongPress}
          />
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    borderTopWidth: 1,
    paddingTop: 8,
    paddingHorizontal: 4,
    shadowColor: '#0F172A',
    shadowOpacity: 0.04,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: -2 },
    elevation: 6,
  },
  tabItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
  },
  iconSlot: {
    width: 44,
    height: 26,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -3,
    right: 4,
    minWidth: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 1.5,
    paddingHorizontal: 3,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9,
    fontWeight: '800',
  },
  label: {
    fontSize: 11,
  },
});
