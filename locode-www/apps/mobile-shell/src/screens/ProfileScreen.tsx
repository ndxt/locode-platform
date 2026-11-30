import { useEffect, useState } from 'react';
import {
  Alert,
  Image,
  ImageBackground,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useNavigation } from '@react-navigation/native';
import type { NativeStackNavigationProp } from '@react-navigation/native-stack';
import { useCurrentLocale } from '@shenbi/i18n/core';
import {
  fetchApplicationName,
  fetchCurrentUser,
  type LoginMode,
  type CurrentUserProfile,
} from '../api';
import { shellText } from '../i18n';
import { useShellSession, useSignOut } from '../session';
import { loadStoredLoginMeta, loadStoredLoginMode, type StoredLoginMeta } from '../storage';
import type { RootStackParamList } from '../types';
import { ErrorIcon, ServerIcon } from './login-icons';
import brand from '../../assets/locode-l-mark.png';
import ribbon from '../../assets/profile-card-ribbon.png';
import { ChatIcon } from '../im/ui';
import { shellVersion } from '../build-config';

export function ProfileScreen() {
  useCurrentLocale();
  const navigation = useNavigation<NativeStackNavigationProp<RootStackParamList>>();
  const { settings, token } = useShellSession();
  const signOut = useSignOut();
  const [meta, setMeta] = useState<StoredLoginMeta>({});
  const [profile, setProfile] = useState<CurrentUserProfile>();
  const [loginMode, setLoginMode] = useState<LoginMode>();
  const [appName, setAppName] = useState<string>();

  useEffect(() => {
    let active = true;
    void Promise.all([loadStoredLoginMeta(), loadStoredLoginMode()]).then(([value, mode]) => {
      if (active) {
        setMeta(value);
        setLoginMode(mode);
      }
    });
    if (settings && token) {
      void fetchCurrentUser(settings.apiBaseUrl, token)
        .then((value) => {
          if (active) setProfile(value);
        })
        .catch(() => undefined);
      void fetchApplicationName(settings.apiBaseUrl, settings.applicationId, token).then(
        (value) => {
          if (active) setAppName(value);
        },
      );
    }
    return () => {
      active = false;
    };
  }, [settings, token]);

  const name = profile?.userName || meta.userName || meta.loginName || '—';
  const account = meta.loginName || profile?.loginName || '—';
  const initials = account === '—' ? 'L' : Array.from(account).slice(0, 2).join('').toUpperCase();

  return (
    <SafeAreaView edges={['top', 'left', 'right']} style={styles.screen}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <Text style={styles.title} accessibilityRole="header">
            {shellText('profileTab')}
          </Text>
          <View style={styles.brand}>
            <Image source={brand} style={styles.mark} />
            <Text style={styles.wordmark}>Locode</Text>
          </View>
        </View>
        <ImageBackground
          source={ribbon}
          imageStyle={styles.ribbon}
          style={styles.card}
          resizeMode="cover"
        >
          <View style={styles.identity}>
            <View style={styles.avatar}>
              <Text style={styles.initials}>{initials}</Text>
            </View>
            <View style={styles.identityText}>
              <Text style={styles.name}>{name}</Text>
              <Text style={styles.account}>
                {shellText('loginAccountLabel')}
                {'\u3000'}
                {account}
              </Text>
            </View>
          </View>
          <View style={styles.directory}>
            <Text style={styles.directoryLabel}>{shellText('loginDirectory')}</Text>
            <Text style={styles.directoryValue}>
              {meta.directoryName ||
                (loginMode
                  ? shellText(loginMode === 'ldap' ? 'enterpriseLogin' : 'passwordLogin')
                  : '—')}
            </Text>
          </View>
        </ImageBackground>
        <Text style={styles.section} accessibilityRole="header">
          {shellText('appInfoSection')}
        </Text>
        <View style={styles.row}>
          <TabIcon kind="menu" color="#202636" />
          <Text style={styles.label}>{shellText('currentAppLabel')}</Text>
          <Text style={styles.value}>{appName || settings?.applicationId || '—'}</Text>
        </View>
        <Pressable
          testID="profile-server"
          accessibilityRole="button"
          onPress={() => navigation.navigate('Settings')}
          style={styles.row}
        >
          <ServerIcon color="#202636" />
          <View style={styles.server}>
            <Text style={styles.label}>{shellText('serverAddressLabel')}</Text>
            <Text style={styles.address}>{settings?.apiBaseUrl}</Text>
          </View>
          <Text style={styles.chevron}>›</Text>
        </Pressable>
        <View style={styles.row}>
          <ErrorIcon color="#202636" />
          <Text style={styles.label}>{shellText('appVersionLabel')}</Text>
          <Text style={styles.value}>v{shellVersion}</Text>
        </View>
        <Pressable
          testID="profile-sign-out"
          accessibilityRole="button"
          style={styles.signout}
          onPress={() => {
            Alert.alert(shellText('confirmSignOut'), shellText('confirmSignOutMessage'), [
              { text: shellText('cancel'), style: 'cancel' },
              { text: shellText('signOut'), style: 'destructive', onPress: signOut },
            ]);
          }}
        >
          <Text style={styles.signoutText}>{shellText('signOut')}</Text>
        </Pressable>
      </ScrollView>
    </SafeAreaView>
  );
}

export function TabIcon({
  kind,
  color,
}: {
  kind: 'home' | 'profile' | 'menu' | 'more' | 'chat';
  color: string;
}) {
  if (kind === 'chat') return <ChatIcon color={color} />;
  if (kind === 'profile')
    return (
      <View style={styles.icon}>
        <View style={[styles.head, { borderColor: color }]} />
        <View style={[styles.shoulders, { borderColor: color }]} />
      </View>
    );
  if (kind === 'home')
    return (
      <View style={styles.icon}>
        <View style={[styles.roof, { borderColor: color }]} />
        <View style={[styles.house, { borderColor: color }]} />
      </View>
    );
  if (kind === 'more') return <Text style={{ color, fontSize: 24, lineHeight: 25 }}>•••</Text>;
  return (
    <View style={styles.grid}>
      {[0, 1, 2, 3].map((key) => (
        <View key={key} style={[styles.square, { borderColor: color }]} />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, backgroundColor: '#FFFFFF' },
  content: {
    flexGrow: 1,
    padding: 24,
    paddingBottom: 28,
    maxWidth: 560,
    width: '100%',
    alignSelf: 'center',
  },
  header: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 28,
  },
  title: { fontSize: 30, fontWeight: '700', color: '#111522' },
  brand: { flexDirection: 'row', gap: 6, alignItems: 'center' },
  mark: { width: 22, height: 24, resizeMode: 'contain' },
  wordmark: { fontSize: 21, fontWeight: '700', color: '#101321', letterSpacing: -0.7 },
  card: {
    backgroundColor: '#E8EDFC',
    borderRadius: 24,
    overflow: 'hidden',
    padding: 20,
    marginBottom: 28,
  },
  ribbon: { width: '65%', left: undefined, right: -12, top: -16, height: '120%', opacity: 0.65 },
  identity: { flexDirection: 'row', alignItems: 'center', gap: 14, minHeight: 94 },
  identityText: { flex: 1 },
  avatar: {
    width: 60,
    height: 60,
    borderRadius: 30,
    backgroundColor: '#284BFA',
    alignItems: 'center',
    justifyContent: 'center',
  },
  initials: { color: '#FFFFFF', fontSize: 24, fontWeight: '600' },
  name: { color: '#111522', fontSize: 25, fontWeight: '700' },
  account: { color: '#4B5366', fontSize: 13, marginTop: 6 },
  directory: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    borderTopWidth: 1,
    borderTopColor: '#BBC6E0',
    paddingTop: 16,
    marginTop: 16,
  },
  directoryLabel: { color: '#4B5366', fontSize: 13 },
  directoryValue: { color: '#283654', fontSize: 13, fontWeight: '600', flexShrink: 1 },
  section: { color: '#111522', fontSize: 20, fontWeight: '700', marginBottom: 12 },
  row: {
    minHeight: 76,
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    borderBottomWidth: 1,
    borderBottomColor: '#E1E5EF',
    paddingVertical: 14,
  },
  label: { fontSize: 15, fontWeight: '500', color: '#202636' },
  value: { fontSize: 13, color: '#687080', marginLeft: 'auto', flexShrink: 1, textAlign: 'right' },
  server: { flex: 1, gap: 5 },
  address: { fontSize: 12, color: '#687080' },
  chevron: { fontSize: 26, color: '#687080' },
  signout: {
    marginTop: 40,
    minHeight: 50,
    borderRadius: 25,
    borderWidth: 1,
    borderColor: '#C48686',
    justifyContent: 'center',
    alignItems: 'center',
  },
  signoutText: { color: '#AA3030', fontSize: 16, fontWeight: '600' },
  icon: { width: 24, height: 24, alignItems: 'center', justifyContent: 'center' },
  head: { width: 9, height: 9, borderRadius: 5, borderWidth: 1.8, marginBottom: 3 },
  shoulders: {
    width: 18,
    height: 9,
    borderTopLeftRadius: 10,
    borderTopRightRadius: 10,
    borderWidth: 1.8,
  },
  house: {
    width: 16,
    height: 13,
    borderWidth: 1.8,
    borderTopWidth: 0,
    marginTop: 5,
    borderRadius: 2,
  },
  roof: {
    width: 12,
    height: 12,
    borderTopWidth: 1.8,
    borderLeftWidth: 1.8,
    transform: [{ rotate: '45deg' }],
    position: 'absolute',
    top: 2,
  },
  grid: { width: 22, height: 22, flexDirection: 'row', flexWrap: 'wrap', gap: 3 },
  square: { width: 9, height: 9, borderWidth: 1.6, borderRadius: 2 },
});
