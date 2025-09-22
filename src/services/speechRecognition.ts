// Best-effort speech recognition wrapper.
// Tries Web Speech API first, then common Capacitor/Cordova plugins at runtime.

export const isNativePlatform = (): boolean => {
  try {
    const Cap: any = (window as any).Capacitor;
    return !!(Cap && typeof Cap.isNativePlatform === 'function' && Cap.isNativePlatform());
  } catch (e) {
    return false;
  }
};

export const hasWebSpeech = (): boolean => {
  return !!(window as any).SpeechRecognition || !!(window as any).webkitSpeechRecognition;
};

export async function requestPermission(): Promise<boolean> {
  // For native plugins, attempt to request permission via plugin if available
  try {
    const Cap: any = (window as any).Capacitor;
    if (isNativePlatform() && Cap?.Plugins?.SpeechRecognition && typeof Cap.Plugins.SpeechRecognition.requestPermission === 'function') {
      const res = await Cap.Plugins.SpeechRecognition.requestPermission();
      if (typeof res === 'object' && 'value' in res) return !!res.value;
      return !!res;
    }
  } catch (e) {
    console.warn('Native speech permission request failed', e);
  }

  // Web: no explicit permission API beyond microphone; return true if Web Speech exists
  return hasWebSpeech();
}

export async function startListeningOnce(): Promise<{ success: boolean; transcript?: string; error?: string }> {
  // Web flow
  if (hasWebSpeech()) {
    // Ensure the page has microphone permission first (some browsers block SpeechRecognition
    // if microphone permission hasn't been granted via getUserMedia). On native platforms
    // we should request runtime permission via the Capacitor Permissions API first and
    // retry getUserMedia if necessary.
    let stream: MediaStream | null = null;
    try {
      if (isNativePlatform()) {
        try {
          const Cap: any = (window as any).Capacitor;
          // Try to use the runtime proxy first
          const permProxy = Cap?.Plugins?.Permissions || Cap?.Permissions;
          if (permProxy && typeof permProxy.request === 'function') {
            try {
              await permProxy.request({ name: 'microphone' as any });
            } catch (e) {
              // ignore - we'll still try getUserMedia and handle errors below
              console.warn('Capacitor Permissions.request for microphone failed', e);
            }
          } else {
            // Fallback to dynamic import of Capacitor core if available
            try {
              const core: any = await import('@capacitor/core');
              if (core?.Permissions && typeof core.Permissions.request === 'function') {
                try { await core.Permissions.request({ name: 'microphone' as any }); } catch (e) { console.warn('Core.Permissions.request failed', e); }
              }
            } catch (e) {
              // ignore
            }
          }
        } catch (e) {
          console.warn('Native microphone permission attempt failed', e);
        }
      }

      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    } catch (e: any) {
      // If getUserMedia was denied on native, try requesting Capacitor permission once more
      try {
        if (isNativePlatform()) {
          const Cap: any = (window as any).Capacitor;
          const permProxy = Cap?.Plugins?.Permissions || Cap?.Permissions;
          if (permProxy && typeof permProxy.request === 'function') {
            try {
              await permProxy.request({ name: 'microphone' as any });
              stream = await navigator.mediaDevices.getUserMedia({ audio: true });
            } catch (e2) {
              // still failed
            }
          }
        }
      } catch (inner) {
        // ignore
      }

      if (!stream) return { success: false, error: e?.message || 'Microphone permission denied or not-allowed' };
    }

    // Stop tracks immediately after gaining permission; SpeechRecognition uses the microphone separately.
    try { stream.getTracks().forEach(t => t.stop()); } catch (e) { /* ignore */ }

    return new Promise((resolve) => {
      const SpeechRecognitionAPI: any = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
      if (!SpeechRecognitionAPI) return resolve({ success: false, error: 'No Web Speech API' });
      try {
        const recognition = new SpeechRecognitionAPI();
        recognition.continuous = false;
        recognition.interimResults = false;
        recognition.lang = 'en-US';
        recognition.onresult = (ev: any) => {
          const t = ev.results[ev.results.length - 1][0].transcript;
          recognition.stop();
          resolve({ success: true, transcript: t });
        };
        recognition.onerror = (ev: any) => { resolve({ success: false, error: ev?.error || 'speech error' }); };
        recognition.onend = () => { /* nothing */ };
        recognition.start();
      } catch (e: any) {
        resolve({ success: false, error: e?.message || String(e) });
      }
    });
  }

  // Native attempts
  try {
    const Cap: any = (window as any).Capacitor;
    // Capacitor plugin typical proxy
    if (isNativePlatform() && Cap?.Plugins?.SpeechRecognition && typeof Cap.Plugins.SpeechRecognition.startListening === 'function') {
      const res = await Cap.Plugins.SpeechRecognition.startListening();
      // plugin may return { matches: ['...'] } or { value: '...' }
      const transcript = res?.matches?.[0] || res?.value || res?.transcript || undefined;
      return { success: !!transcript, transcript };
    }

    // Cordova-style plugin
    const cordovaPlug = (window as any).cordova?.plugins?.speechRecognition || (window as any).plugins?.speechRecognition;
    if (cordovaPlug && typeof cordovaPlug.startListening === 'function') {
      return new Promise((resolve) => {
        cordovaPlug.startListening(
          (matches: string[]) => resolve({ success: true, transcript: matches?.[0] }),
          (err: any) => resolve({ success: false, error: err?.message || String(err) }),
          { language: 'en-US', matches: 1 }
        );
      });
    }
  } catch (e) {
    console.warn('Native speech recognition failed', e);
  }

  return { success: false, error: 'No speech recognition available' };
}

export default { isNativePlatform, hasWebSpeech, requestPermission, startListeningOnce };
