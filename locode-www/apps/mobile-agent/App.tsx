import React from 'react';
import { NavigationContainer } from '@react-navigation/native';
import { createNativeStackNavigator } from '@react-navigation/native-stack';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { ChatScreen } from './src/screens/ChatScreen';
import { LoginScreen } from './src/screens/LoginScreen';
import { ScanScreen } from './src/screens/ScanScreen';
import type { RootStackParamList } from './src/types';

const Stack = createNativeStackNavigator<RootStackParamList>();

export default function App() {
  return (
    <SafeAreaProvider>
      <NavigationContainer>
        <Stack.Navigator
          initialRouteName="Scan"
          screenOptions={{
            headerShadowVisible: false,
            headerTitleAlign: 'center',
          }}
        >
          <Stack.Screen name="Scan" component={ScanScreen} options={{ title: '扫码接入' }} />
          <Stack.Screen name="Login" component={LoginScreen} options={{ title: '登录验证' }} />
          <Stack.Screen
            name="Chat"
            component={ChatScreen}
            options={{ title: 'AI 对话', gestureEnabled: false }}
          />
        </Stack.Navigator>
      </NavigationContainer>
    </SafeAreaProvider>
  );
}
