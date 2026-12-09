import { Tabs } from 'expo-router';
import React from 'react';
import { ShopixoTabBar } from '@/components/common/ShopixoTabBar';

export default function MainTabsLayout() {
  return (
    <Tabs
      tabBar={(props) => <ShopixoTabBar {...props} />}
      screenOptions={{
        headerShown: false,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Home' }} />
      <Tabs.Screen name="categories" options={{ title: 'Categories' }} />
      <Tabs.Screen name="deals" options={{ title: 'Deals' }} />
      <Tabs.Screen name="cart" options={{ title: 'Cart' }} />
      <Tabs.Screen name="account" options={{ title: 'Profile' }} />
    </Tabs>
  );
}
