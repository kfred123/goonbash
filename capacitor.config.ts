import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.goonbash.game',
  appName: 'GoonBash',
  webDir: 'frontend/dist',
  android: {
    backgroundColor: '#000000'
  },
  server: {
    androidScheme: 'https',
    cleartext: false
  }
};

export default config;
