import { useEffect, useMemo, useRef, useState, type ReactNode, type Ref } from 'react';
import {
  ActivityIndicator,
  Image,
  ImageBackground,
  Keyboard,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import type { NativeStackScreenProps } from '@react-navigation/native-stack';
import { CommonActions } from '@react-navigation/native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { shellVersion } from '../build-config';
import {
  beginSlide,
  loadLdapDirectories,
  loadLoginConfig,
  loginWithPassword,
  type LdapDirectoryOption,
  type LoginMode,
} from '../api';
import { displayShellMessage, shellError, shellText } from '../i18n';
import { MobileLanguageSelector } from '../locale';
import { resolveLoginMode } from '../login-mode';
import { useShellSession } from '../session';
import {
  saveAutoLoginCredential,
  saveStoredLoginMode,
  saveStoredLoginMeta,
  saveStoredToken,
} from '../storage';
import { fade, useShellColors, useShellScheme, type ShellPalette } from '../styles';
import logoMark from '../../assets/locode-l-mark.png';
import loginHero from '../../assets/login-hero-bg.png';
import type { RootStackParamList } from '../types';
import {
  CheckIcon,
  ErrorIcon,
  EyeIcon,
  HelpIcon,
  LockIcon,
  PersonIcon,
  ServerIcon,
} from './login-icons';
import { SlideVerify } from './SlideVerify';
import { LoginModeSwitch } from './LoginModeSwitch';

type ErrorKind = 'account' | 'captcha' | 'form';

export function LoginScreen({ navigation }: NativeStackScreenProps<RootStackParamList, 'Login'>) {
  useCurrentLocale();
  const palette = useShellColors();
  const scheme = useShellScheme();
  const styles = useMemo(() => createLoginStyles(palette), [palette]);
  const { settings, setToken } = useShellSession();
  const passwordRef = useRef<TextInput>(null);
  const [loginMode, setLoginMode] = useState<LoginMode>('password');
  const [ldapDirectories, setLdapDirectories] = useState<LdapDirectoryOption[]>([]);
  const [directoryId, setDirectoryId] = useState('');
  const [directoryError, setDirectoryError] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [passwordVisible, setPasswordVisible] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const submittingRef = useRef(false);
  const [signingIn, setSigningIn] = useState(false);
  const [captchaEnabled, setCaptchaEnabled] = useState(true);
  const [configReady, setConfigReady] = useState(false);
  const [configAttempt, setConfigAttempt] = useState(0);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [errorKind, setErrorKind] = useState<ErrorKind>('form');

  useEffect(() => {
    if (!settings) {
      navigation.replace('Settings');
      return;
    }
    let active = true;
    setConfigReady(false);
    setDirectoryError('');
    setLdapDirectories([]);
    setDirectoryId('');
    setLoginMode('password');
    void Promise.all([
      loadLoginConfig(settings.apiBaseUrl),
      loadLdapDirectories(settings.apiBaseUrl).catch((nextError: unknown) => {
        if (active)
          setDirectoryError(displayShellMessage(shellError(nextError, 'directoryLoadFailed')));
        return [];
      }),
    ])
      .then(([config, directories]) => {
        if (!active) return;
        setCaptchaEnabled(config.captchaEnabled);
        setLdapDirectories(directories);
        const firstDirectory = directories[0];
        if (firstDirectory) {
          setDirectoryId((current) =>
            current && directories.some((item) => item.directoryId === current)
              ? current
              : firstDirectory.directoryId,
          );
        } else {
          setDirectoryId('');
        }
        setLoginMode(resolveLoginMode(directories));
      })
      .catch((nextError: unknown) => {
        if (active) showError(displayShellMessage(shellError(nextError, 'captchaFailed')), 'form');
      })
      .finally(() => {
        if (active) setConfigReady(true);
      });
    return () => {
      active = false;
    };
  }, [configAttempt, navigation, settings]);

  function showError(message: string, kind: ErrorKind) {
    setErrorKind(kind);
    setError(message);
  }

  function selectLoginMode(nextMode: LoginMode) {
    if (submittingRef.current || !configReady) return;
    setLoginMode(resolveLoginMode(ldapDirectories, nextMode));
    setError('');
    if (nextMode === 'ldap' && !directoryId && ldapDirectories[0]) {
      setDirectoryId(ldapDirectories[0].directoryId);
    }
  }

  function selectDirectory(nextDirectoryId: string) {
    if (submittingRef.current) return;
    setDirectoryId(nextDirectoryId);
    if (errorKind === 'form') {
      setError('');
    }
  }

  function changeUsername(value: string) {
    setUsername(value);
    if (errorKind === 'form' || (errorKind === 'account' && value.trim() && password)) {
      setError('');
    }
  }

  function changePassword(value: string) {
    setPassword(value);
    if (errorKind === 'form' || (errorKind === 'account' && username.trim() && value)) {
      setError('');
    }
  }

  async function submit(): Promise<boolean> {
    if (!settings || !configReady || submittingRef.current) return false;
    if (!username.trim() || !password) {
      showError(shellText('accountRequired'), 'account');
      return false;
    }
    submittingRef.current = true;
    setSubmitting(true);
    Keyboard.dismiss();
    setError('');
    try {
      let resolvedDirectoryId = directoryId.trim() || ldapDirectories[0]?.directoryId || '';
      let resolvedDirectoryName = selectedDirectory?.directoryName;
      if (loginMode === 'ldap' && !resolvedDirectoryId) {
        const directories = await loadLdapDirectories(settings.apiBaseUrl);
        setLdapDirectories(directories);
        setDirectoryError('');
        const firstDirectory = directories[0];
        if (!firstDirectory) {
          showError(shellText('noLoginDirectory'), 'form');
          return false;
        }
        resolvedDirectoryId = firstDirectory.directoryId;
        resolvedDirectoryName = firstDirectory.directoryName;
        setDirectoryId(resolvedDirectoryId);
      }
      const slide = captchaEnabled ? await beginSlide(settings.apiBaseUrl) : undefined;
      setSigningIn(true);
      const login = await loginWithPassword(
        settings.apiBaseUrl,
        {
          username: username.trim(),
          password,
          mode: loginMode,
          ...(loginMode === 'ldap' ? { directoryId: resolvedDirectoryId } : {}),
          ...(slide ? { checkCode: slide.checkCode } : {}),
        },
        slide?.sessionToken,
      );
      await saveStoredToken(login.token);
      await saveStoredLoginMode(loginMode);
      await saveAutoLoginCredential({
        userCode: login.userCode,
        accessToken: login.token,
      });
      await saveStoredLoginMeta({
        loginName: username.trim(),
        userName: login.userName,
        directoryName: loginMode === 'ldap' ? resolvedDirectoryName : undefined,
      });
      setToken(login.token);
      navigation.dispatch(CommonActions.reset({ index: 0, routes: [{ name: 'Shell' }] }));
      return true;
    } catch (nextError) {
      showError(displayShellMessage(shellError(nextError, 'loginFailed')), 'form');
      return false;
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
      setSigningIn(false);
    }
  }

  const loginBlocked = submitting || !configReady;
  const accountInvalid = errorKind === 'account' && !!error && !username.trim();
  const passwordInvalid = errorKind === 'account' && !!error && !password;
  const accountHelper = accountInvalid ? error : undefined;
  const passwordHelper = passwordInvalid && username.trim() ? error : undefined;
  const selectedDirectory =
    ldapDirectories.find((item) => item.directoryId === directoryId) ?? ldapDirectories[0];

  return (
    <SafeAreaView style={styles.screen} edges={['right', 'bottom', 'left']}>
      <StatusBar
        barStyle={scheme === 'dark' ? 'light-content' : 'dark-content'}
        backgroundColor={palette.surface}
      />
      <KeyboardAvoidingView
        style={styles.screen}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      >
        <ScrollView
          contentContainerStyle={styles.scroll}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="on-drag"
        >
          <View style={styles.column}>
            <ImageBackground source={loginHero} style={styles.hero} resizeMode="cover">
              <SafeAreaView edges={['top']} style={styles.heroSafe}>
                <View style={styles.topBar}>
                  <View style={styles.brand}>
                    <Image source={logoMark} style={styles.logo} resizeMode="contain" />
                    <Text style={styles.wordmark}>Locode</Text>
                  </View>
                  <MobileLanguageSelector />
                </View>
                <View>
                  <Text style={styles.title} accessibilityRole="header">
                    {shellText('loginTitle')}
                  </Text>
                  <Text style={styles.subtitle}>{shellText('loginSubtitle')}</Text>
                </View>
              </SafeAreaView>
            </ImageBackground>
            <View style={styles.form}>
              {configReady && ldapDirectories.length > 0 ? (
                <LoginModeSwitch
                  value={loginMode}
                  disabled={loginBlocked}
                  onChange={selectLoginMode}
                />
              ) : null}
              {loginMode === 'ldap' && ldapDirectories.length > 1 ? (
                <View style={styles.directoryBlock}>
                  <Text style={styles.directoryTitle}>{shellText('loginDirectory')}</Text>
                  <View style={styles.directoryList}>
                    {ldapDirectories.map((item) => {
                      const selected = selectedDirectory?.directoryId === item.directoryId;
                      return (
                        <Pressable
                          key={item.directoryId}
                          testID={`login-directory-${item.directoryId}`}
                          accessibilityRole="radio"
                          accessibilityState={{ checked: selected }}
                          accessibilityLabel={item.directoryName}
                          onPress={() => selectDirectory(item.directoryId)}
                          style={[styles.directoryChip, selected && styles.directoryChipOn]}
                        >
                          <Text
                            style={[
                              styles.directoryChipLabel,
                              selected && styles.directoryChipLabelOn,
                            ]}
                          >
                            {item.directoryName}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              ) : loginMode === 'ldap' && selectedDirectory ? (
                <View style={styles.directorySingleRow} testID="login-directory-current">
                  <Text style={styles.directorySingleLabel}>
                    {shellText('loginDirectory')}：{selectedDirectory.directoryName}
                  </Text>
                </View>
              ) : null}
              <OutlinedField
                palette={palette}
                editable={!submitting}
                label={shellText('account')}
                value={username}
                onChangeText={changeUsername}
                invalid={accountInvalid}
                helper={accountHelper}
                icon="person"
                testID="login-account"
                autoComplete="username"
                textContentType="username"
                returnKeyType="next"
                blurOnSubmit={false}
                onSubmitEditing={() => passwordRef.current?.focus()}
              />
              <OutlinedField
                spaced
                palette={palette}
                editable={!submitting}
                label={shellText('password')}
                value={password}
                onChangeText={changePassword}
                invalid={passwordInvalid}
                helper={passwordHelper}
                icon="lock"
                secureTextEntry={!passwordVisible}
                testID="login-password"
                autoComplete="password"
                textContentType="password"
                returnKeyType="go"
                inputRef={passwordRef}
                onSubmitEditing={() => {
                  if (!loginBlocked) void submit();
                }}
                trailing={
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={
                      passwordVisible ? shellText('hidePassword') : shellText('showPassword')
                    }
                    testID="login-password-visibility"
                    hitSlop={{ top: 4, bottom: 4, left: 4, right: 4 }}
                    style={styles.eyeButton}
                    onPress={() => setPasswordVisible((current) => !current)}
                  >
                    <EyeIcon color={palette.onSurfaceVariant} off={!passwordVisible} />
                  </Pressable>
                }
              />
              <View style={styles.optionRow}>
                <View
                  testID="login-remember"
                  accessible
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: true }}
                  accessibilityLabel={shellText('rememberSignIn')}
                  accessibilityHint={shellText('rememberHelp')}
                  style={styles.remember}
                >
                  <View style={styles.checkboxHit}>
                    <View style={styles.checkbox}>
                      <CheckIcon color={palette.onPrimary} />
                    </View>
                  </View>
                  <Text style={styles.rememberLabel}>{shellText('rememberSignIn')}</Text>
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={shellText('rememberHelpLabel')}
                  accessibilityState={{ expanded: helpOpen }}
                  testID="login-help"
                  style={({ pressed }) => [styles.helpButton, pressed && styles.helpPressed]}
                  onPress={() => setHelpOpen((current) => !current)}
                >
                  <HelpIcon color={palette.onSurfaceVariant} />
                </Pressable>
              </View>
              {helpOpen ? (
                <View style={styles.helpCard}>
                  <Text style={styles.helpText}>{shellText('rememberHelp')}</Text>
                </View>
              ) : null}
              {captchaEnabled ? (
                <SlideVerify
                  disabled={loginBlocked}
                  signingIn={signingIn}
                  invalid={errorKind === 'captcha' && !!error}
                  onVerified={async () => {
                    if (!(await submit())) throw new Error('Login was not completed');
                  }}
                />
              ) : null}
              {errorKind === 'captcha' && error ? (
                <Text style={styles.fieldError} accessibilityLiveRegion="polite">
                  {error}
                </Text>
              ) : null}
              <View style={styles.actions}>
                {(errorKind === 'form' && error) || directoryError ? (
                  <View
                    testID="login-error-banner"
                    accessibilityRole="alert"
                    accessibilityLiveRegion="polite"
                    style={styles.banner}
                  >
                    <ErrorIcon color={palette.onErrorContainer} />
                    <Text style={styles.bannerText}>
                      {errorKind === 'form' && error ? error : directoryError}
                    </Text>
                    {directoryError && !(errorKind === 'form' && error) ? (
                      <Pressable
                        testID="login-retry-directory"
                        accessibilityRole="button"
                        disabled={loginBlocked}
                        onPress={() => setConfigAttempt((attempt) => attempt + 1)}
                        hitSlop={8}
                      >
                        <Text style={{ color: palette.onErrorContainer, fontWeight: '600' }}>
                          {shellText('retry')}
                        </Text>
                      </Pressable>
                    ) : null}
                  </View>
                ) : null}
                {captchaEnabled ? null : (
                  <Pressable
                    accessibilityRole="button"
                    accessibilityLabel={shellText('signIn')}
                    accessibilityState={{ disabled: loginBlocked, busy: submitting }}
                    testID="login-submit"
                    disabled={loginBlocked}
                    android_ripple={
                      loginBlocked
                        ? undefined
                        : { color: fade(palette.onPrimary, 0.24), foreground: true }
                    }
                    style={({ pressed }) => [
                      styles.button,
                      !submitting && loginBlocked && styles.buttonDisabled,
                      pressed && !loginBlocked && styles.buttonPressed,
                    ]}
                    onPress={() => void submit()}
                  >
                    {submitting ? (
                      <ActivityIndicator
                        color={palette.onPrimary}
                        size="small"
                        style={styles.spinner}
                      />
                    ) : (
                      <Text style={[styles.buttonText, loginBlocked && styles.buttonTextDisabled]}>
                        {shellText('signIn')}
                      </Text>
                    )}
                  </Pressable>
                )}
              </View>
              <Pressable
                accessibilityRole="button"
                accessibilityLabel={shellText('changeServer')}
                testID="login-change-server"
                android_ripple={{ color: fade(palette.primary, 0.12) }}
                style={({ pressed }) => [styles.changeServer, pressed && styles.buttonPressed]}
                disabled={submitting}
                onPress={() => navigation.navigate('Settings')}
              >
                <ServerIcon color={palette.primary} />
                <Text style={styles.changeServerLabel}>{shellText('changeServer')}</Text>
              </Pressable>
              <Text style={styles.version}>
                {shellText('versionLabel', { version: shellVersion })}
              </Text>
            </View>
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function OutlinedField({
  palette,
  editable,
  label,
  value,
  onChangeText,
  invalid = false,
  helper,
  icon,
  spaced = false,
  trailing,
  inputRef,
  testID,
  secureTextEntry,
  returnKeyType,
  onSubmitEditing,
  blurOnSubmit,
  textContentType,
  autoComplete,
}: {
  palette: ShellPalette;
  editable?: boolean;
  label: string;
  value: string;
  onChangeText: (value: string) => void;
  invalid?: boolean;
  helper?: string;
  icon: 'person' | 'lock';
  spaced?: boolean;
  trailing?: ReactNode;
  inputRef?: Ref<TextInput>;
  testID?: string;
  secureTextEntry?: boolean;
  returnKeyType?: 'next' | 'go';
  onSubmitEditing?: () => void;
  blurOnSubmit?: boolean;
  textContentType?: 'username' | 'password';
  autoComplete?: 'username' | 'password';
}) {
  const [focused, setFocused] = useState(false);
  const floated = focused || value.length > 0;
  const borderColor = invalid ? palette.error : focused ? palette.primary : palette.outline;
  const iconColor = invalid ? palette.error : focused ? palette.primary : palette.onSurfaceVariant;
  const labelColor = invalid ? palette.error : focused ? palette.primary : palette.onSurfaceVariant;

  return (
    <View style={[fieldStyles.block, spaced && fieldStyles.spaced]}>
      <View
        style={[
          fieldStyles.box,
          {
            backgroundColor: palette.surface,
            borderColor,
            borderWidth: focused || invalid ? 2 : 1,
          },
        ]}
      >
        <View style={fieldStyles.leading} pointerEvents="none">
          {icon === 'person' ? (
            <PersonIcon color={iconColor} />
          ) : (
            <LockIcon color={iconColor} cutout={palette.surface} />
          )}
        </View>
        <TextInput
          ref={inputRef}
          testID={testID}
          style={[
            fieldStyles.input,
            { color: palette.onSurface, paddingRight: trailing || invalid ? 52 : 16 },
          ]}
          value={value}
          onChangeText={onChangeText}
          secureTextEntry={secureTextEntry}
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          importantForAutofill="yes"
          textContentType={textContentType}
          autoComplete={autoComplete}
          returnKeyType={returnKeyType}
          blurOnSubmit={blurOnSubmit}
          onSubmitEditing={onSubmitEditing}
          selectionColor={palette.primary}
          cursorColor={palette.primary}
          editable={editable}
          accessibilityLabel={label}
          accessibilityHint={invalid ? helper : undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
        />
        <Text
          pointerEvents="none"
          style={[
            fieldStyles.label,
            floated ? fieldStyles.labelFloated : fieldStyles.labelRest,
            {
              color: labelColor,
              backgroundColor: floated ? palette.surface : 'transparent',
            },
          ]}
        >
          {label}
        </Text>
        {invalid && !trailing ? (
          <View style={fieldStyles.errorIcon} pointerEvents="none">
            <ErrorIcon color={palette.error} />
          </View>
        ) : null}
        {trailing}
      </View>
      {helper ? (
        <Text
          style={[fieldStyles.helper, { color: palette.error }]}
          accessibilityLiveRegion="polite"
        >
          {helper}
        </Text>
      ) : null}
    </View>
  );
}

const fieldStyles = StyleSheet.create({
  block: {
    paddingTop: 8,
  },
  spaced: {
    marginTop: 8,
  },
  box: {
    height: 56,
    borderRadius: 12,
    justifyContent: 'center',
  },
  leading: {
    position: 'absolute',
    left: 12,
    width: 24,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    height: 56,
    paddingLeft: 48,
    paddingVertical: 0,
    fontSize: 16,
    lineHeight: 24,
    textAlignVertical: 'center',
    includeFontPadding: false,
  },
  label: {
    position: 'absolute',
    includeFontPadding: false,
  },
  labelRest: {
    left: 48,
    top: 16,
    fontSize: 16,
    lineHeight: 24,
  },
  labelFloated: {
    left: 12,
    top: -8,
    paddingHorizontal: 4,
    fontSize: 12,
    lineHeight: 16,
  },
  errorIcon: {
    position: 'absolute',
    right: 12,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  helper: {
    marginTop: 4,
    marginLeft: 16,
    fontSize: 12,
    lineHeight: 16,
  },
});

function createLoginStyles(palette: ShellPalette) {
  return StyleSheet.create({
    screen: {
      flex: 1,
      backgroundColor: palette.surface,
    },
    scroll: {
      flexGrow: 1,
    },
    column: {
      flexGrow: 1,
      width: '100%',
      maxWidth: 480,
      alignSelf: 'center',
    },
    hero: { height: 274, backgroundColor: '#E7EBFC' },
    heroSafe: {
      flex: 1,
      paddingHorizontal: 24,
      paddingBottom: 24,
      justifyContent: 'space-between',
    },
    form: { paddingHorizontal: 24, paddingTop: 24, paddingBottom: 8 },
    brand: { flexDirection: 'row', alignItems: 'center', gap: 8 },
    wordmark: { fontSize: 24, fontWeight: '700', color: '#101321', letterSpacing: -0.8 },
    topBar: {
      height: 64,
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'space-between',
    },
    logo: {
      width: 30,
      height: 34,
    },
    title: {
      color: palette.onSurface,
      fontSize: 34,
      lineHeight: 44,
      fontWeight: '700',
    },
    subtitle: {
      marginTop: 8,
      marginBottom: 0,
      color: palette.onSurfaceVariant,
      fontSize: 14,
      lineHeight: 20,
    },
    directoryBlock: {
      marginBottom: 12,
      gap: 8,
    },
    directoryTitle: {
      color: palette.onSurfaceVariant,
      fontSize: 12,
      lineHeight: 16,
      fontWeight: '500',
    },
    directoryList: {
      flexDirection: 'row',
      flexWrap: 'wrap',
      gap: 8,
    },
    directoryChip: {
      minHeight: 36,
      paddingHorizontal: 14,
      borderRadius: 18,
      borderWidth: 1,
      borderColor: palette.outline,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.surface,
    },
    directoryChipOn: {
      borderColor: palette.primary,
      backgroundColor: palette.primaryContainer,
    },
    directoryChipLabel: {
      color: palette.onSurfaceVariant,
      fontSize: 13,
      lineHeight: 18,
      fontWeight: '500',
      includeFontPadding: false,
    },
    directoryChipLabelOn: {
      color: palette.onPrimaryContainer,
      fontWeight: '600',
    },
    directorySingleRow: {
      marginBottom: 8,
      paddingVertical: 6,
      paddingHorizontal: 12,
      borderRadius: 8,
      alignSelf: 'flex-start',
      backgroundColor: palette.surfaceContainerLow,
    },
    directorySingleLabel: {
      color: palette.onSurfaceVariant,
      fontSize: 12,
      lineHeight: 16,
    },
    optionRow: {
      minHeight: 48,
      marginTop: 8,
      flexDirection: 'row',
      alignItems: 'center',
    },
    remember: {
      minHeight: 48,
      flex: 1,
      flexDirection: 'row',
      alignItems: 'center',
    },
    checkboxHit: {
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    checkbox: {
      width: 18,
      height: 18,
      borderRadius: 2,
      alignItems: 'center',
      justifyContent: 'center',
      backgroundColor: palette.primary,
    },
    rememberLabel: {
      flexShrink: 1,
      color: palette.onSurface,
      fontSize: 14,
      lineHeight: 20,
    },
    helpButton: {
      width: 48,
      height: 48,
      borderRadius: 24,
      alignItems: 'center',
      justifyContent: 'center',
    },
    helpPressed: {
      backgroundColor: fade(palette.primary, 0.12),
    },
    helpCard: {
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 16,
      backgroundColor: palette.surfaceContainerLow,
    },
    helpText: {
      color: palette.onSurfaceVariant,
      fontSize: 12,
      lineHeight: 16,
    },
    fieldError: {
      marginTop: 4,
      marginLeft: 16,
      color: palette.error,
      fontSize: 12,
      lineHeight: 16,
    },
    actions: {
      marginTop: 12,
      gap: 12,
    },
    banner: {
      flexDirection: 'row',
      alignItems: 'center',
      gap: 12,
      borderRadius: 12,
      paddingVertical: 12,
      paddingHorizontal: 16,
      backgroundColor: palette.errorContainer,
    },
    bannerText: {
      flex: 1,
      color: palette.onErrorContainer,
      fontSize: 14,
      lineHeight: 20,
    },
    button: {
      height: 56,
      borderRadius: 28,
      alignItems: 'center',
      justifyContent: 'center',
      overflow: 'hidden',
      backgroundColor: palette.primary,
    },
    buttonDisabled: {
      backgroundColor: fade(palette.onSurface, 0.12),
    },
    buttonPressed: {
      opacity: 0.92,
    },
    buttonText: {
      color: palette.onPrimary,
      fontSize: 16,
      lineHeight: 24,
      fontWeight: '500',
      includeFontPadding: false,
    },
    buttonTextDisabled: {
      color: fade(palette.onSurface, 0.38),
    },
    spinner: {
      width: 20,
      height: 20,
    },
    eyeButton: {
      position: 'absolute',
      right: 4,
      top: 4,
      width: 48,
      height: 48,
      alignItems: 'center',
      justifyContent: 'center',
    },
    changeServer: {
      minHeight: 48,
      marginTop: 16,
      alignSelf: 'center',
      flexDirection: 'row',
      alignItems: 'center',
      justifyContent: 'center',
      gap: 8,
      paddingHorizontal: 16,
      borderRadius: 24,
      overflow: 'hidden',
    },
    changeServerLabel: {
      color: palette.primary,
      fontSize: 16,
      lineHeight: 24,
      fontWeight: '500',
      includeFontPadding: false,
    },
    version: {
      marginTop: 'auto',
      paddingTop: 16,
      paddingBottom: 8,
      textAlign: 'center',
      color: palette.onSurfaceVariant,
      fontSize: 12,
      lineHeight: 16,
    },
  });
}
