import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Text, TouchableOpacity, View } from 'react-native';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { useNavigation, useRoute } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { fetchCurrentUser, fetchRuntimeMenus, loginWithAutoCredential } from '../api';
import { displayShellMessage, shellError, shellText, ShellUiError } from '../i18n';
import { MobileLanguageSelector } from '../locale';
import { buildShellMenu, type ShellMenuEntry, type ShellTabs } from '../menu';
import { resolveEntryPageId } from '../settings';
import { restoreSession } from '../session-restore';
import { useShellSession, useSignOut } from '../session';
import {
  clearAutoLoginCredential,
  clearStoredToken,
  loadAutoLoginCredential,
  saveAutoLoginCredential,
  saveStoredToken,
} from '../storage';
import { colors, sharedStyles } from '../styles';
import {
  MORE_TAB_ROUTE,
  menuTabRoute,
  type EntryListRouteParams,
  type MenuStackParamList,
  type MenuTabParams,
  type MoreTabParams,
  type PageListRouteParams,
  type RootStackParamList,
  type ShellTabParamList,
} from '../types';
import { RuntimeWebView } from './RuntimeWebView';

const Tab = createBottomTabNavigator<ShellTabParamList>();
const Stack = createNativeStackNavigator<MenuStackParamList>();

export function ShellScreen() {
  useCurrentLocale();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const signOut = useSignOut();
  const { settings, token, setToken } = useShellSession();
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const [menu, setMenu] = useState<ShellTabs | null>(null);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(true);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!settings || !tokenRef.current) {
      navigation.replace(settings ? 'Login' : 'Settings');
      return undefined;
    }
    const apiBaseUrl = settings.apiBaseUrl;
    const applicationId = settings.applicationId;
    const currentToken = tokenRef.current;
    let active = true;
    setLoading(true);
    setError('');
    void (async () => {
      try {
        let activeToken = currentToken;
        try {
          await fetchCurrentUser(apiBaseUrl, activeToken);
        } catch (nextError) {
          if (!(nextError instanceof ShellUiError) || !nextError.authRequired) throw nextError;
          const restored = await restoreSession({
            credential: await loadAutoLoginCredential(),
            currentUser: (token) => fetchCurrentUser(apiBaseUrl, token),
            autoLogin: (credential) => loginWithAutoCredential(apiBaseUrl, credential),
          });
          if (!restored) {
            await clearStoredToken();
            await clearAutoLoginCredential();
            setToken(null);
            navigation.replace('Login');
            return;
          }
          await saveStoredToken(restored.token);
          if (restored.credential) await saveAutoLoginCredential(restored.credential);
          setToken(restored.token);
          activeToken = restored.token;
        }
        const payload = await fetchRuntimeMenus(apiBaseUrl, applicationId, activeToken);
        if (active) setMenu(buildShellMenu(payload));
      } catch (nextError) {
        if (!active) return;
        if (nextError instanceof ShellUiError && nextError.authRequired) {
          navigation.replace('Login');
          return;
        }
        setError(displayShellMessage(shellError(nextError, 'menuFailed')));
      } finally {
        if (active) setLoading(false);
      }
    })();

    return () => {
      active = false;
    };
  }, [attempt, navigation, setToken, settings]);

  if (loading) {
    return (
      <View style={sharedStyles.center}>
        <ActivityIndicator color={colors.primary} />
        <Text style={sharedStyles.centerText}>{shellText('loadingMenus')}</Text>
      </View>
    );
  }

  const entryPageId = settings ? resolveEntryPageId(settings) : '';
  if (
    !error &&
    entryPageId &&
    (!menu || (menu.tabs.length === 0 && menu.overflow.length === 0))
  ) {
    return <EntryPageStack pageId={entryPageId} />;
  }

  if (error || !menu || (menu.tabs.length === 0 && menu.overflow.length === 0)) {
    return (
      <View style={sharedStyles.center}>
        <Text style={sharedStyles.centerText}>{error || shellText('noMenus')}</Text>
        {error ? (
          <TouchableOpacity
            accessibilityRole="button"
            style={sharedStyles.button}
            onPress={() => setAttempt((current) => current + 1)}
          >
            <Text style={sharedStyles.buttonText}>{shellText('retry')}</Text>
          </TouchableOpacity>
        ) : null}
        <TouchableOpacity
          accessibilityRole="button"
          style={sharedStyles.secondaryButton}
          onPress={signOut}
        >
          <Text style={sharedStyles.secondaryButtonText}>{shellText('signOut')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return <ShellTabs menu={menu} />;
}

function ShellHeaderActions() {
  useCurrentLocale();
  const signOut = useSignOut();
  return (
    <View style={sharedStyles.headerActions}>
      <MobileLanguageSelector />
      <TouchableOpacity accessibilityRole="button" onPress={signOut}>
        <Text style={sharedStyles.headerAction}>{shellText('signOut')}</Text>
      </TouchableOpacity>
    </View>
  );
}

function stackScreenOptions() {
  return {
    headerShadowVisible: false,
    headerTitleAlign: 'center' as const,
    headerRight: () => <ShellHeaderActions />,
  };
}

function ShellTabs({ menu }: { menu: ShellTabs }) {
  useCurrentLocale();
  return (
    <Tab.Navigator
      screenOptions={{
        headerShown: false,
        tabBarActiveTintColor: colors.primary,
        tabBarInactiveTintColor: colors.muted,
        tabBarStyle: { backgroundColor: colors.panel },
      }}
    >
      {menu.tabs.map((entry) => (
        <Tab.Screen
          key={entry.key}
          name={menuTabRoute(entry)}
          component={MenuTabScreen}
          initialParams={{ entry }}
          options={{ tabBarLabel: entry.title || shellText('unnamedMenu') }}
        />
      ))}
      {menu.overflow.length > 0 ? (
        <Tab.Screen
          name={MORE_TAB_ROUTE}
          component={MoreTabScreen}
          initialParams={{ entries: menu.overflow }}
          options={{ tabBarLabel: shellText('more') }}
        />
      ) : null}
    </Tab.Navigator>
  );
}

function EntryPageStack({ pageId }: { pageId: string }) {
  useCurrentLocale();
  const title = shellText('shellTitle');
  return (
    <Stack.Navigator screenOptions={stackScreenOptions}>
      <Stack.Screen
        name="Page"
        component={WebViewScreen}
        initialParams={{ pageId, title }}
        options={{ title }}
      />
    </Stack.Navigator>
  );
}

function MenuTabScreen() {
  const route = useRoute();
  const entry = (route.params as MenuTabParams | undefined)?.entry;
  if (!entry) return null;
  return <MenuStack entry={entry} />;
}

function MoreTabScreen() {
  const route = useRoute();
  const entries = (route.params as MoreTabParams | undefined)?.entries ?? [];
  return <MoreStack entries={entries} />;
}

function MenuStack({ entry }: { entry: ShellMenuEntry }) {
  useCurrentLocale();
  const title = entry.title || shellText('unnamedMenu');
  return (
    <Stack.Navigator
      initialRouteName={entry.pageId ? 'Page' : 'List'}
      screenOptions={stackScreenOptions}
    >
      <Stack.Screen
        name="List"
        component={PageListScreen}
        initialParams={{ title, pages: entry.pages }}
        options={{ title }}
      />
      <Stack.Screen
        name="Page"
        component={WebViewScreen}
        {...(entry.pageId ? { initialParams: { pageId: entry.pageId, title } } : {})}
      />
    </Stack.Navigator>
  );
}

function MoreStack({ entries }: { entries: ShellMenuEntry[] }) {
  useCurrentLocale();
  return (
    <Stack.Navigator initialRouteName="Entries" screenOptions={stackScreenOptions}>
      <Stack.Screen
        name="Entries"
        component={EntryListScreen}
        initialParams={{ entries }}
        options={{ title: shellText('more') }}
      />
      <Stack.Screen name="List" component={PageListScreen} />
      <Stack.Screen name="Page" component={WebViewScreen} />
    </Stack.Navigator>
  );
}

function PageListScreen({ route, navigation }: NativeStackScreenProps<MenuStackParamList, 'List'>) {
  useCurrentLocale();
  const pages: PageListRouteParams['pages'] = route.params?.pages ?? [];
  return (
    <FlatList
      style={sharedStyles.screen}
      data={pages}
      keyExtractor={(item) => item.key}
      ListEmptyComponent={<Text style={sharedStyles.centerText}>{shellText('noPages')}</Text>}
      renderItem={({ item }) => (
        <TouchableOpacity
          accessibilityRole="button"
          style={sharedStyles.row}
          onPress={() =>
            navigation.navigate('Page', {
              pageId: item.pageId,
              title: item.title || shellText('unnamedMenu'),
            })
          }
        >
          <Text style={sharedStyles.rowTitle}>{item.title || shellText('unnamedMenu')}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

function EntryListScreen({
  route,
  navigation,
}: NativeStackScreenProps<MenuStackParamList, 'Entries'>) {
  useCurrentLocale();
  const entries: EntryListRouteParams['entries'] = route.params?.entries ?? [];
  return (
    <FlatList
      style={sharedStyles.screen}
      data={entries}
      keyExtractor={(item) => item.key}
      renderItem={({ item }) => (
        <TouchableOpacity
          accessibilityRole="button"
          style={sharedStyles.row}
          onPress={() => {
            const title = item.title || shellText('unnamedMenu');
            if (item.pageId) {
              navigation.navigate('Page', { pageId: item.pageId, title });
              return;
            }
            navigation.navigate('List', { title, pages: item.pages });
          }}
        >
          <Text style={sharedStyles.rowTitle}>{item.title || shellText('unnamedMenu')}</Text>
        </TouchableOpacity>
      )}
    />
  );
}

function WebViewScreen({ route }: NativeStackScreenProps<MenuStackParamList, 'Page'>) {
  return <RuntimeWebView pageId={route.params.pageId} title={route.params.title} />;
}
