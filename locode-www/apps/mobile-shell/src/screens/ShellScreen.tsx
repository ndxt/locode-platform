import { useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { createBottomTabNavigator } from '@react-navigation/bottom-tabs';
import { getFocusedRouteNameFromRoute, useNavigation, useRoute } from '@react-navigation/native';
import {
  createNativeStackNavigator,
  type NativeStackNavigationProp,
  type NativeStackScreenProps,
} from '@react-navigation/native-stack';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { fetchCurrentUser, fetchRuntimeMenus, loginWithAutoCredential } from '../api';
import { displayShellMessage, shellError, shellText, ShellUiError } from '../i18n';
import { MobileLanguageSelector } from '../locale';
import { buildShellMenu, type ShellMenuEntry, type ShellTabs as ShellTabsData } from '../menu';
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
  HOME_TAB_ROUTE,
  PROFILE_TAB_ROUTE,
  CHAT_TAB_ROUTE,
  menuTabRoute,
  type EntryListRouteParams,
  type MenuStackParamList,
  type MenuTabParams,
  type MoreTabParams,
  type PageListRouteParams,
  type RootStackParamList,
  type ShellTabParamList,
} from '../types';
import { ProfileScreen } from './ProfileScreen';
import { NavigationIcon } from './NavigationIcon';
import { RuntimeWebView } from './RuntimeWebView';
import { NativeImProvider, useNativeImContext, useNativeImSelector } from '../im/provider';
import { ChatNavigator } from '../im/screens';
import { chatText } from '../im/strings';
import { messageSummary } from '../im/model';

const Tab = createBottomTabNavigator<ShellTabParamList>();
const Stack = createNativeStackNavigator<MenuStackParamList>();

export function ShellScreen() {
  useCurrentLocale();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { settings, token, setToken } = useShellSession();
  const tokenRef = useRef(token);
  tokenRef.current = token;
  const [menu, setMenu] = useState<ShellTabsData | null>(null);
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

  return (
    <NativeImProvider>
      <ShellTabs
        menu={menu ?? { tabs: [], overflow: [] }}
        error={error}
        onRetry={() => setAttempt((current) => current + 1)}
      />
    </NativeImProvider>
  );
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

function ShellTabs({
  menu,
  error,
  onRetry,
}: {
  menu: ShellTabsData;
  error: string;
  onRetry: () => void;
}) {
  useCurrentLocale();
  const unread = useNativeImSelector((state) => state.totalUnread);
  const insets = useSafeAreaInsets();
  const [warm, setWarm] = useState(false);
  useEffect(() => {
    // Mount only the lightweight native tabs once the first screen has painted.
    // Business WebViews remain lazy; opening chat doesn't create another WebView.
    const task = requestIdleCallback(() => setWarm(true), { timeout: 1500 });
    return () => cancelIdleCallback(task);
  }, []);
  const tabBarStyle = useMemo(
    () => ({
      backgroundColor: '#FFFFFF',
      borderTopColor: '#EDF0F5',
      borderTopWidth: StyleSheet.hairlineWidth,
      elevation: 0,
      height: 56 + Math.max(insets.bottom, 8),
      paddingTop: 5,
      paddingBottom: Math.max(insets.bottom, 8),
      paddingHorizontal: 8,
    }),
    [insets.bottom],
  );
  return (
    <View style={{ flex: 1 }}>
      <Tab.Navigator
        initialRouteName={
          menu.tabs[0]
            ? menuTabRoute(menu.tabs[0])
            : menu.overflow.length > 0
              ? MORE_TAB_ROUTE
              : HOME_TAB_ROUTE
        }
        backBehavior="initialRoute"
        screenOptions={{
          headerShown: false,
          animation: 'none',
          freezeOnBlur: true,
          tabBarActiveTintColor: '#3267F4',
          tabBarInactiveTintColor: '#9299A7',
          tabBarStyle,
          tabBarLabelStyle: { fontSize: 11, lineHeight: 14, fontWeight: '500', marginTop: 3 },
          tabBarIconStyle: { height: 27 },
          tabBarIcon: ({ color, focused }) => (
            <NavigationIcon kind="menu" color={color} focused={focused} />
          ),
        }}
      >
        <Tab.Screen
          name={CHAT_TAB_ROUTE}
          component={ChatNavigator}
          options={({ route }) => ({
            lazy: !warm,
            tabBarLabel: chatText('chat'),
            tabBarBadge: unread > 0 ? (unread > 99 ? '99+' : unread) : undefined,
            tabBarBadgeStyle: { backgroundColor: '#F25F72', fontSize: 10 },
            tabBarIcon: ({ color, focused }) => (
              <NavigationIcon kind="chat" color={color} focused={focused} />
            ),
            tabBarStyle:
              getFocusedRouteNameFromRoute(route) && getFocusedRouteNameFromRoute(route) !== 'Chats'
                ? { display: 'none' }
                : tabBarStyle,
          })}
        />
        {menu.tabs.length === 0 && menu.overflow.length === 0 ? (
          <Tab.Screen
            name={HOME_TAB_ROUTE}
            options={{
              tabBarLabel: shellText('homeTab'),
              tabBarIcon: ({ color, focused }) => (
                <NavigationIcon kind="home" color={color} focused={focused} />
              ),
            }}
          >
            {() => <EntryHome error={error} onRetry={onRetry} />}
          </Tab.Screen>
        ) : null}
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
            options={{
              tabBarLabel: shellText('more'),
              tabBarIcon: ({ color, focused }) => (
                <NavigationIcon kind="more" color={color} focused={focused} />
              ),
            }}
          />
        ) : null}
        <Tab.Screen
          name={PROFILE_TAB_ROUTE}
          component={ProfileScreen}
          options={{
            lazy: !warm,
            tabBarLabel: shellText('profileTab'),
            tabBarIcon: ({ color, focused }) => (
              <NavigationIcon kind="profile" color={color} focused={focused} />
            ),
          }}
        />
      </Tab.Navigator>
      <IncomingNotification />
    </View>
  );
}

function IncomingNotification() {
  const notification = useNativeImSelector((state) => state.notification);
  const { session } = useNativeImContext();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const insets = useSafeAreaInsets();
  return notification ? (
    <Pressable
      accessibilityRole="button"
      onPress={() => {
        const target = notification.target;
        session.clearNotification();
        navigation.navigate('Shell', {
          screen: CHAT_TAB_ROUTE,
          params: { screen: 'Conversation', params: { target }, initial: false },
        });
      }}
      style={{
        position: 'absolute',
        top: insets.top + 10,
        left: 16,
        right: 16,
        backgroundColor: '#FFFFFF',
        borderWidth: 1,
        borderColor: '#DBE3FF',
        borderRadius: 18,
        padding: 16,
        elevation: 5,
      }}
    >
      <Text style={{ fontWeight: '700', color: '#263654', marginBottom: 5 }}>
        {notification.target.title}
      </Text>
      <Text numberOfLines={1} style={{ color: '#7C879C', fontSize: 13 }}>
        {messageSummary(notification.message)}
      </Text>
    </Pressable>
  ) : null;
}

function EntryHome({ error, onRetry }: { error: string; onRetry: () => void }) {
  const { settings } = useShellSession();
  const pageId = settings ? resolveEntryPageId(settings) : '';
  if (error || !pageId) {
    return (
      <View style={sharedStyles.center}>
        <Text style={sharedStyles.centerText}>{error || shellText('noMenus')}</Text>
        {error ? (
          <TouchableOpacity
            accessibilityRole="button"
            style={sharedStyles.button}
            onPress={onRetry}
          >
            <Text style={sharedStyles.buttonText}>{shellText('retry')}</Text>
          </TouchableOpacity>
        ) : null}
      </View>
    );
  }
  return <EntryPageStack pageId={pageId} />;
}

function EntryPageStack({ pageId }: { pageId: string }) {
  useCurrentLocale();
  const title = shellText('shellTitle');
  return (
    <Stack.Navigator screenOptions={{ headerShown: false }}>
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
