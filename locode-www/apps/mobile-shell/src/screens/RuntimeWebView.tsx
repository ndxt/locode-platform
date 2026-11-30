import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type Ref,
} from 'react';
import { ActivityIndicator, BackHandler, Text, TouchableOpacity, View } from 'react-native';
import { useIsFocused, useNavigation } from '@react-navigation/native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  WebView as NativeWebView,
  type WebViewMessageEvent,
  type WebViewNavigation,
  type WebViewProps,
} from 'react-native-webview';
import { useCurrentLocale } from '@shenbi/i18n/core';
import { LOCODE_MOBILE_SHELL_USER_AGENT } from '../../../application-runtime-path';
import {
  CLEAR_SHELL_STORAGE_SCRIPT,
  createBridgeScript,
  createSafeAreaScript,
  GO_BACK_SCRIPT,
  parseBridgeMessage,
} from '../bridge';
import { shellText } from '../i18n';
import { buildShellBootstrapDocument, buildShellPageUrl } from '../page-url';
import { useShellSession, useSignOut, useUpdateToken } from '../session';
import { colors, sharedStyles } from '../styles';
import { registerWebViewCleaner } from '../webview-clean';

const WebView = NativeWebView as unknown as (
  props: WebViewProps & { ref?: Ref<NativeWebView> },
) => ReactElement | null;

export function RuntimeWebView({ pageId, title }: { pageId: string; title: string }) {
  const locale = useCurrentLocale();
  const navigation = useNavigation();
  const focused = useIsFocused();
  const insets = useSafeAreaInsets();
  const signOut = useSignOut();
  const updateToken = useUpdateToken();
  const { settings, token } = useShellSession();
  const webRef = useRef<NativeWebView>(null);
  const [canGoBack, setCanGoBack] = useState(false);
  const [pageTitle, setPageTitle] = useState(title);
  const [failed, setFailed] = useState(false);
  const sourceUri = useMemo(() => {
    if (!settings) return '';
    return buildShellPageUrl(settings.h5BaseUrl, settings.applicationId, pageId);
  }, [pageId, settings]);
  const documentTokenRef = useRef<string | null>(null);
  const documentPageRef = useRef('');
  const historyClearedRef = useRef(false);
  if (sourceUri !== documentPageRef.current) {
    documentPageRef.current = sourceUri;
    documentTokenRef.current = token;
    historyClearedRef.current = false;
  } else if (!documentTokenRef.current && token) {
    documentTokenRef.current = token;
  }
  const documentToken = documentTokenRef.current;
  const bootstrap = useMemo(
    () =>
      documentToken && sourceUri ? buildShellBootstrapDocument(sourceUri, documentToken) : null,
    [documentToken, sourceUri],
  );
  const source = useMemo(
    () => (bootstrap ? { html: bootstrap.html, baseUrl: bootstrap.baseUrl } : undefined),
    [bootstrap],
  );
  const safeAreaScript = useMemo(
    () => createSafeAreaScript({ topInset: insets.top, bottomInset: insets.bottom }),
    [insets.bottom, insets.top],
  );
  const injectedScript = useMemo(
    () =>
      token ? createBridgeScript(token, { topInset: insets.top, bottomInset: insets.bottom }) : '',
    [insets.bottom, insets.top, token],
  );

  const goBackInWebView = useCallback(() => {
    webRef.current?.injectJavaScript(GO_BACK_SCRIPT);
  }, []);

  useEffect(
    () =>
      registerWebViewCleaner(() => {
        webRef.current?.injectJavaScript(CLEAR_SHELL_STORAGE_SCRIPT);
      }),
    [],
  );

  useEffect(() => {
    if (!focused) return undefined;
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      if (!canGoBack) return false;
      goBackInWebView();
      return true;
    });
    return () => subscription.remove();
  }, [canGoBack, focused, goBackInWebView]);

  useEffect(() => {
    const showBack = canGoBack || navigation.canGoBack();
    navigation.setOptions({
      title: pageTitle || title || shellText('unnamedMenu'),
      headerBackVisible: false,
      headerLeft: showBack
        ? () => (
            <TouchableOpacity
              accessibilityRole="button"
              onPress={() => {
                if (canGoBack) goBackInWebView();
                else navigation.goBack();
              }}
            >
              <Text style={sharedStyles.headerAction}>{shellText('back')}</Text>
            </TouchableOpacity>
          )
        : () => null,
    });
  }, [canGoBack, goBackInWebView, locale, navigation, pageTitle, title]);

  if (!settings || !token || !sourceUri || !source) return null;

  if (failed) {
    return (
      <View style={sharedStyles.center}>
        <Text style={sharedStyles.centerText}>{shellText('pageFailed')}</Text>
        <TouchableOpacity
          accessibilityRole="button"
          style={sharedStyles.button}
          onPress={() => {
            setFailed(false);
            webRef.current?.reload();
          }}
        >
          <Text style={sharedStyles.buttonText}>{shellText('retry')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <WebView
      ref={webRef}
      style={sharedStyles.webView}
      source={source}
      applicationNameForUserAgent={LOCODE_MOBILE_SHELL_USER_AGENT}
      cacheEnabled
      cacheMode="LOAD_DEFAULT"
      domStorageEnabled
      saveFormDataDisabled
      sharedCookiesEnabled={false}
      thirdPartyCookiesEnabled={false}
      setSupportMultipleWindows={false}
      allowsBackForwardNavigationGestures
      injectedJavaScriptBeforeContentLoaded={injectedScript}
      startInLoadingState
      renderLoading={() => (
        <View style={sharedStyles.center}>
          <ActivityIndicator color={colors.primary} />
        </View>
      )}
      originWhitelist={['http://*', 'https://*']}
      onShouldStartLoadWithRequest={(request: { url: string }) =>
        request.url.startsWith('http://') ||
        request.url.startsWith('https://') ||
        request.url.startsWith('about:')
      }
      onLoadEnd={(event: { nativeEvent: { url: string } }) => {
        const url = event.nativeEvent.url || '';
        webRef.current?.injectJavaScript(safeAreaScript);
        if (!historyClearedRef.current && url.includes('__locodePreview=')) {
          historyClearedRef.current = true;
          webRef.current?.clearHistory?.();
          setCanGoBack(false);
        }
      }}
      onNavigationStateChange={(state: WebViewNavigation) => {
        if (!historyClearedRef.current) return;
        setCanGoBack(state.canGoBack);
      }}
      onError={() => setFailed(true)}
      onHttpError={(event: { nativeEvent: { url: string; statusCode: number } }) => {
        if (event.nativeEvent.url === sourceUri && event.nativeEvent.statusCode >= 400) {
          setFailed(true);
        }
      }}
      onMessage={(event: WebViewMessageEvent) => {
        const message = parseBridgeMessage(event.nativeEvent.data);
        if (!message) return;
        if (message.type === 'title') {
          if (message.title.trim()) setPageTitle(message.title.trim());
          return;
        }
        if (message.type === 'navigation') {
          setCanGoBack(message.canGoBack);
          return;
        }
        if (message.type === 'token') {
          void updateToken(message.token);
          return;
        }
        signOut();
      }}
    />
  );
}
