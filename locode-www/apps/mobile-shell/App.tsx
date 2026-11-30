import './src/i18n';
import { useCallback, useEffect, useState } from 'react';
import { StatusBar, View } from 'react-native';
import { NavigationContainer } from '@react-navigation/native';
import * as SplashScreen from 'expo-splash-screen';
import { isRunningInExpoGo } from 'expo';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { fetchCurrentUser, loginWithAutoCredential } from './src/api';
import { shellText } from './src/i18n';
import { bootstrapMobileLocale, MobileLanguageSelector } from './src/locale';
import { ShellSessionProvider } from './src/session';
import { BrandIntro } from './src/screens/BrandIntro';
import { LoginScreen } from './src/screens/LoginScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { ShellScreen } from './src/screens/ShellScreen';
import { restoreSession } from './src/session-restore';
import { defaultShellSettings, type ShellSettings } from './src/settings';
import {
  clearAutoLoginCredential,
  clearStoredToken,
  loadAutoLoginCredential,
  loadStoredSettings,
  loadStoredToken,
  saveAutoLoginCredential,
  saveStoredToken,
} from './src/storage';
import { colors } from './src/styles';
import type { RootStackParamList } from './src/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

if (!isRunningInExpoGo()) SplashScreen.setOptions({ duration: 320, fade: true });
void SplashScreen.preventAutoHideAsync().catch(() => undefined);

export default function App() {
  useCurrentLocale();
  const [ready, setReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const [settings, setSettings] = useState<ShellSettings | null>(null);
  const [token, setToken] = useState<string | null>(null);

  useEffect(() => {
    void (async () => {
      let nextSettings = defaultShellSettings;
      let nextToken: string | null = null;
      try {
        const [, storedSettings, storedToken, storedCredential] = await Promise.all([
          bootstrapMobileLocale(),
          loadStoredSettings(),
          loadStoredToken(),
          loadAutoLoginCredential(),
        ]);
        nextSettings = storedSettings ?? defaultShellSettings;
        nextToken = storedToken ?? null;
        if (storedToken || storedCredential) {
          const restored = await restoreSession({
            sessionToken: storedToken,
            credential: storedCredential,
            currentUser: (token) => fetchCurrentUser(nextSettings.apiBaseUrl, token),
            autoLogin: (credential) => loginWithAutoCredential(nextSettings.apiBaseUrl, credential),
          });
          if (restored) {
            nextToken = restored.token;
            if (restored.token !== storedToken) await saveStoredToken(restored.token);
            if (restored.credential) await saveAutoLoginCredential(restored.credential);
          } else {
            nextToken = null;
            await clearStoredToken();
            await clearAutoLoginCredential();
          }
        }
      } catch {
        // Keep the native splash from sticking if storage or session restore fails.
      }
      setSettings(nextSettings);
      setToken(nextToken);
      setReady(true);
    })();
  }, []);

  const hideSplash = useCallback(() => {
    void SplashScreen.hideAsync();
  }, []);
  const finishIntro = useCallback(() => {
    setIntroDone(true);
  }, []);

  const initialRouteName = !settings ? 'Settings' : !token ? 'Login' : 'Shell';

  return (
    <View style={{ flex: 1, backgroundColor: '#F5F7FF' }} onLayout={hideSplash}>
      <StatusBar barStyle="dark-content" backgroundColor={introDone ? colors.bg : '#F5F7FF'} />
      {ready ? (
        <SafeAreaProvider>
          <ShellSessionProvider value={{ settings, token, setSettings, setToken }}>
            <NavigationContainer>
              <Stack.Navigator
                initialRouteName={initialRouteName}
                screenOptions={{
                  headerShadowVisible: false,
                  headerTitleAlign: 'center',
                  headerRight: () => <MobileLanguageSelector />,
                }}
              >
                <Stack.Screen
                  name="Settings"
                  component={SettingsScreen}
                  options={{ title: shellText('settingsTitle') }}
                />
                <Stack.Screen
                  name="Login"
                  component={LoginScreen}
                  options={{
                    headerShown: false,
                    headerRight: () => null,
                    title: shellText('loginTitle'),
                  }}
                />
                <Stack.Screen
                  name="Shell"
                  component={ShellScreen}
                  options={{ headerShown: false, title: shellText('shellTitle') }}
                />
              </Stack.Navigator>
            </NavigationContainer>
          </ShellSessionProvider>
        </SafeAreaProvider>
      ) : null}
      {introDone ? null : <BrandIntro release={ready} onDone={finishIntro} />}
    </View>
  );
}
