import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'app.clave.piano',
  appName: 'Clave',
  webDir: 'dist',
  server: {
    androidScheme: 'https',
  },
};

export default config;
