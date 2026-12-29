import { AlertProvider } from '@/template';
import { SafeAreaProvider } from 'react-native-safe-area-context';
import { Stack } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { LanguageProvider } from '@/contexts/LanguageContext';
import { ServerProvider } from '@/contexts/ServerContext';
import { Pressable, ScrollView, Text, View } from 'react-native';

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

// Экран на случай сбоя: в релизной сборке JS-ошибка раньше просто роняла
// приложение. Теперь вместо вылета показывается причина и кнопка «Попробовать снова».
export function ErrorBoundary({ error, retry }: { error: Error; retry: () => void }) {
  const msg = (error && error.message) || String(error);
  return (
    <View style={{ flex: 1, backgroundColor: '#0D1117' }}>
      <ScrollView
        contentContainerStyle={{
          flexGrow: 1,
          justifyContent: 'center',
          alignItems: 'stretch',
          padding: 24,
        }}
      >
        <Text style={{ color: '#F85149', fontSize: 18, fontWeight: '700', marginBottom: 12, textAlign: 'center' }}>
          Что-то сломалось / Something broke
        </Text>
        <Text style={{ color: '#E6EDF3', fontSize: 13, marginBottom: 8, textAlign: 'center' }} selectable>
          {msg}
        </Text>
        {error?.stack ? (
          <Text style={{ color: '#484F58', fontSize: 10, marginBottom: 20, textAlign: 'left' }} selectable>
            {error.stack.slice(0, 2000)}
          </Text>
        ) : null}
        <Pressable
          onPress={retry}
          style={{
            backgroundColor: '#58A6FF',
            paddingHorizontal: 20,
            paddingVertical: 10,
            borderRadius: 8,
            alignSelf: 'center',
          }}
        >
          <Text style={{ color: '#0D1117', fontWeight: '700' }}>Попробовать снова / Try again</Text>
        </Pressable>
      </ScrollView>
    </View>
  );
}
