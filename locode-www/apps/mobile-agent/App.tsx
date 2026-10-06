import { mobileText } from './src/i18n';
import { useCurrentLocale } from '@shenbi/i18n/core';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator } from 'react-native';
import { bootstrapMobileLocale, MobileLanguageSelector } from './src/locale';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChatScreen } from './src/screens/ChatScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import type { RootStackParamList } from './src/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  useCurrentLocale();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    void bootstrapMobileLocale().then(() => setReady(true));
  }, []);
  if (!ready) return <ActivityIndicator />;
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="Scan"
          screenOptions={{
            headerShadowVisible: false,
            headerTitleAlign: 'center',
            headerRight: () => <MobileLanguageSelector />,
          }}
        >
          <Stack.Screen
            name="Scan"
            component={ScanScreen}
            options={{ title: mobileText('scanTitle') }}
          />
          <Stack.Screen
            name="Login"
            component={LoginScreen}
            options={{ title: mobileText('loginTitle') }}
          />
          <Stack.Screen
            name="Chat"
            component={ChatScreen}
            options={{ title: mobileText('chatTitle'), gestureEnabled: false }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
