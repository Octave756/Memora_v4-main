// Note: avoid importing types from '@capacitor/cli' directly to prevent compile errors
// in environments where dev dependencies aren't installed. Use a plain object for runtime.
const config = {
  appId: 'com.memora.app',
  appName: 'Memora',
  webDir: 'dist', // The folder where 'npm run build' outputs your static files
  server: {
    androidScheme: 'https'
  }
};

export default config;
