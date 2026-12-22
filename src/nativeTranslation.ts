import { Platform } from 'react-native';
import { requireOptionalNativeModule } from 'expo';
import { createTranslationClient } from './translation';
import { createMlKitTranslationClient, type MlKitModule } from './mlKitTranslation';

// Android uses only ML Kit: lyric text never falls back to a remote server.
export const nativeTranslationClient = Platform.OS === 'android'
  ? createMlKitTranslationClient(requireOptionalNativeModule<MlKitModule>('VerseTranslation'))
  : createTranslationClient({ baseUrl: process.env.EXPO_PUBLIC_TRANSLATION_API_URL ?? '', allowInsecureLocal: __DEV__ });
