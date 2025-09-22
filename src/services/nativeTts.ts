let TextToSpeech: any = null;

const isNative = typeof (window as any).Capacitor !== 'undefined' && (window as any).Capacitor.isNativePlatform && (window as any).Capacitor.isNativePlatform();

const speak = async (text: string, options?: { lang?: string; rate?: number }) => {
  if (isNative && TextToSpeech && TextToSpeech.TextToSpeech) {
    try {
      await TextToSpeech.TextToSpeech.speak({ text, lang: options?.lang || 'en-US', rate: options?.rate || 1.0 });
      return;
    } catch (e) {
      console.warn('Native TTS failed, falling back to Web Speech API', e);
    }
  }

  // If we are in native mode but plugin wasn't loaded at module init, attempt a runtime import without
  // letting the bundler statically resolve the module. We use eval('import') so Vite/Rollup won't
  // attempt to bundle the optional native plugin when it's not installed.
  if (isNative && !TextToSpeech) {
    try {
      const dynamicImport: any = eval('import');
      const mod = await dynamicImport('@capacitor-community/text-to-speech');
      TextToSpeech = mod;
      if (TextToSpeech && TextToSpeech.TextToSpeech) {
        try {
          await TextToSpeech.TextToSpeech.speak({ text, lang: options?.lang || 'en-US', rate: options?.rate || 1.0 });
          return;
        } catch (e) {
          console.warn('Native TTS speak failed after dynamic import, falling back', e);
        }
      }
    } catch (e) {
      // Plugin not installed or dynamic import failed — fall back to Web Speech API
      console.debug('Dynamic import of native TTS plugin failed or plugin not present', e);
    }
  }

  if ('speechSynthesis' in window) {
    const synth = window.speechSynthesis;
    synth.cancel();
    const u = new SpeechSynthesisUtterance(text);
    if (options?.lang) u.lang = options.lang;
    u.rate = options?.rate ?? 1.0;
    synth.speak(u);
    return;
  }

  console.warn('No TTS available');
};

export default { speak, isNative };
