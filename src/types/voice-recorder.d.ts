declare module '@capacitor-community/voice-recorder' {
  const plugin: any;
  export = plugin;
}

declare module '@capacitor/core' {
  export interface Plugins {
    VoiceRecorder?: any;
  }
}
