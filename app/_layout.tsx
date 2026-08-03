import { AlertProvider } from '@/template';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ServerProvider } from '@/contexts/ServerContext';

export default function RootLayout() {
  return (
    <AlertProvider>
      <LanguageProvider>
        <ServerProvider>
          <SafeAreaProvider>
            <StatusBar style="light" />
            <Stack screenOptions={{ headerShown: false }} />
          </SafeAreaProvider>
        </ServerProvider>
      </LanguageProvider>
    </AlertProvider>
  );
}
