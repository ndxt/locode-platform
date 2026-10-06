import {
  mobileText,
  mobileError,
  displayMobileMessage,
  MobileUiError,
  type MobileMessage,
} from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n/core';
import React, { useEffect, useState } from 'react';
import { ActivityIndicator, StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { CameraView, useCameraPermissions, type BarcodeScanningResult } from 'expo-camera';
import { claimPairing, parseQrPayload } from '../api';
import { clearStoredToken, loadStoredToken } from '../storage';
import { colors, sharedStyles } from '../styles';
import type { ScanScreenProps } from '../types';

export function ScanScreen({ navigation }: ScanScreenProps) {
  useCurrentLocale();
  const [permission, requestPermission] = useCameraPermissions();
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState<string | MobileMessage>('');
  const [storedToken, setStoredToken] = useState<string>();

  useEffect(() => {
    void loadStoredToken().then(setStoredToken);
  }, []);

  async function handleBarcodeScanned(result: BarcodeScanningResult) {
    if (locked) return;
    setLocked(true);
    setError('');
    try {
      const qrPayload = parseQrPayload(result.data);
      if (Date.now() >= Date.parse(qrPayload.expiresAt)) {
        throw new MobileUiError('qrExpired');
      }
      if (storedToken) {
        try {
          const claim = await claimPairing(qrPayload, storedToken);
          navigation.replace('Chat', { qrPayload, claim, token: storedToken });
          return;
        } catch {
          await clearStoredToken();
        }
      }
      navigation.navigate('Login', { qrPayload });
    } catch (nextError) {
      setError(mobileError(nextError, 'scanFailed'));
      setLocked(false);
    }
  }

  if (!permission) {
    return (
      <View style={[sharedStyles.screen, styles.center]}>
        <ActivityIndicator color={colors.primary} />
      </View>
    );
  }

  if (!permission.granted) {
    return (
      <View style={[sharedStyles.screen, styles.permissionContent]}>
        <View style={sharedStyles.panel}>
          <Text style={sharedStyles.title}>{mobileText('cameraPermissionTitle')}</Text>
          <Text style={[sharedStyles.subtitle, styles.permissionText]}>
            {mobileText('cameraPermissionDescription')}
          </Text>
          <TouchableOpacity style={sharedStyles.button} onPress={() => void requestPermission()}>
            <Text style={sharedStyles.buttonText}>{mobileText('allowCamera')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  return (
    <View style={sharedStyles.screen}>
      <CameraView
        style={styles.camera}
        barcodeScannerSettings={{ barcodeTypes: ['qr'] }}
        onBarcodeScanned={locked ? undefined : handleBarcodeScanned}
      >
        <View style={styles.overlay}>
          <View style={styles.scanBox} />
          <Text style={styles.hint}>{mobileText('scanHint')}</Text>
          {locked && (
            <View style={styles.status}>
              <ActivityIndicator color="#ffffff" />
              <Text style={styles.statusText}>{mobileText('connectingProgress')}</Text>
            </View>
          )}
          {error && (
            <TouchableOpacity style={styles.errorBox} onPress={() => setLocked(false)}>
              <Text style={styles.errorText}>{displayMobileMessage(error)}</Text>
              <Text style={styles.retryText}>{mobileText('scanAgain')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </CameraView>
    </View>
  );
}

const styles = StyleSheet.create({
  center: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  permissionContent: {
    justifyContent: 'center',
    padding: 20,
  },
  permissionText: {
    marginVertical: 12,
  },
  camera: {
    flex: 1,
  },
  overlay: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(0, 0, 0, 0.26)',
    padding: 24,
  },
  scanBox: {
    width: 244,
    height: 244,
    borderWidth: 2,
    borderColor: '#ffffff',
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  hint: {
    marginTop: 18,
    color: '#ffffff',
    fontSize: 15,
    fontWeight: '600',
    textAlign: 'center',
  },
  status: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 18,
  },
  statusText: {
    color: '#ffffff',
    fontSize: 14,
  },
  errorBox: {
    marginTop: 18,
    borderRadius: 8,
    backgroundColor: '#fffdf9',
    padding: 12,
  },
  errorText: {
    color: colors.danger,
    fontSize: 13,
    textAlign: 'center',
  },
  retryText: {
    marginTop: 4,
    color: colors.primaryDark,
    fontSize: 13,
    fontWeight: '700',
    textAlign: 'center',
  },
});
