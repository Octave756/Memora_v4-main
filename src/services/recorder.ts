// Cross-platform recorder abstraction
// - Web: uses MediaRecorder + getUserMedia
// - Native (Capacitor): attempts to use Capacitor native recording plugin if present
// This file intentionally does not add native plugin installation steps. See README notes below.

type StartResult = { success: boolean; error?: string };
type StopResult = { success: boolean; dataUrl?: string; duration?: number; error?: string };

let nativeRecordingAvailable = false;
let detectedNativePlugin: any = null;

// Try to detect a Capacitor native recording plugin at runtime.
try {
  const cap = (window as any).Capacitor;
  if (cap && typeof cap.isNativePlatform === 'function' && cap.isNativePlatform()) {
    // We don't know which native plugin (community) the app may have installed.
    // Some apps use: cordova-plugin-media, capacitor-community/voice-recorder, or custom native code.
    // We'll detect the presence of a common plugin namespace and prefer it if found.
    const c = (window as any).cordova || (window as any).plugins || (window as any).VoiceRecorder;
    if (c) {
      nativeRecordingAvailable = true;
      detectedNativePlugin = c;
    }
  }
} catch (e) {
  // ignore
}

// Simple web-based recorder implementation
export async function startWebRecording(options?: { mimeType?: string }) : Promise<StartResult & { stream?: MediaStream }> {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
    return { success: true, stream };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function stopWebRecording(chunks: Blob[], mimeType: string, durationSec?: number): Promise<StopResult> {
  try {
    const blob = new Blob(chunks, { type: mimeType });
    // Convert to data URL
    const reader = new FileReader();
    return await new Promise<StopResult>((resolve) => {
      reader.onload = () => {
        resolve({ success: true, dataUrl: reader.result as string, duration: durationSec });
      };
      reader.onerror = (e) => {
        // Fallback to object URL
        try {
          const audioUrl = URL.createObjectURL(blob);
          resolve({ success: true, dataUrl: audioUrl, duration: durationSec });
        } catch (err) {
          resolve({ success: false, error: 'Failed to read blob' });
        }
      };
      reader.readAsDataURL(blob);
    });
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

// Public API: start/stop - choose native if available and supported
export async function startRecording(preferredMime?: string) : Promise<StartResult & { stream?: MediaStream, mimeType?: string }> {
  // Prefer web flow for in-browser MediaRecorder. Native path has separate helpers below.
  const web = await startWebRecording({ mimeType: preferredMime });
  return { ...web, mimeType: preferredMime };
}

export async function stopRecordingWebFlow(chunks: Blob[], mimeType: string, durationSec?: number) {
  return stopWebRecording(chunks, mimeType, durationSec);
}

export const isNativeRecordingAvailable = () => nativeRecordingAvailable;

// Native plugin helpers (best-effort). These attempt to call common plugin shapes.
export async function startNativeRecording(): Promise<StartResult> {
  try {
    const Cap: any = (window as any).Capacitor;
    if (!Cap || !nativeRecordingAvailable) return { success: false, error: 'Native recorder not available' };
    // Try Capacitor plugin first (explicit support for @capacitor-community/voice-recorder)
    const plugin = Cap.Plugins?.VoiceRecorder || (window as any).VoiceRecorder || detectedNativePlugin || (window as any).plugins?.voiceRecorder;
    if (!plugin) return { success: false, error: 'Native VoiceRecorder plugin not found' };

    // @capacitor-community/voice-recorder / capacitor-voice-recorder exposes startRecording()
    if (typeof plugin.startRecording === 'function') {
      await plugin.startRecording();
      return { success: true };
    }

    // Fallback to common names
    if (typeof plugin.start === 'function') {
      await plugin.start();
      return { success: true };
    }

    // Also try calling via Capacitor.Plugins proxy
    if (Cap.Plugins && Cap.Plugins.VoiceRecorder && typeof Cap.Plugins.VoiceRecorder.start === 'function') {
      await Cap.Plugins.VoiceRecorder.start();
      return { success: true };
    }

    return { success: false, error: 'No compatible start method found on native recorder plugin' };
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

export async function stopNativeRecording(): Promise<StopResult> {
  try {
    const Cap: any = (window as any).Capacitor;
    if (!Cap || !nativeRecordingAvailable) return { success: false, error: 'Native recorder not available' };
    const plugin = Cap.Plugins?.VoiceRecorder || (window as any).VoiceRecorder || detectedNativePlugin || (window as any).plugins?.voiceRecorder;
    if (!plugin) return { success: false, error: 'Native VoiceRecorder plugin not found' };

    let res: any = null;
    // Prefer the Capacitor plugin proxy if available
    if (Cap.Plugins && Cap.Plugins.VoiceRecorder && typeof Cap.Plugins.VoiceRecorder.stopRecording === 'function') {
      res = await Cap.Plugins.VoiceRecorder.stopRecording();
    } else if (typeof plugin.stopRecording === 'function') {
      res = await plugin.stopRecording();
    } else if (typeof plugin.stop === 'function') {
      res = await plugin.stop();
    } else if (Cap.Plugins && Cap.Plugins.VoiceRecorder && typeof Cap.Plugins.VoiceRecorder.stop === 'function') {
      res = await Cap.Plugins.VoiceRecorder.stop();
    } else {
      return { success: false, error: 'No compatible stop method found on native recorder plugin' };
    }

    // Normalize common shapes, with explicit support for capacitor-voice-recorder
    // Expected plugin stopRecording() result shape (from capacitor-voice-recorder):
    // { value: { recordDataBase64?: string, path?: string, msDuration?: number, mimeType?: string } }
    if (!res) return { success: false, error: 'Native recorder returned empty result' };

    // Some plugins return { value: { ... } }
    const inner = res.value || res;

    // If plugin provided base64 audio
    if (inner.recordDataBase64 || inner.recordingDataBase64 || inner.base64) {
      const b64 = inner.recordDataBase64 || inner.recordingDataBase64 || inner.base64;
      const mime = inner.mimeType || 'audio/wav';
      return { success: true, dataUrl: `data:${mime};base64,${b64}`, duration: inner.msDuration ? Math.round(inner.msDuration / 1000) : undefined };
    }

    // If plugin returned a file path
    if (inner.path || inner.filePath || typeof inner === 'string') {
      const pathStr = (inner.path || inner.filePath || (typeof inner === 'string' ? inner : undefined)) as string;
      if (pathStr) {
        try {
          const converted = (Cap && typeof Cap.convertFileSrc === 'function') ? Cap.convertFileSrc(pathStr) : pathStr;
          return { success: true, dataUrl: converted, duration: inner.msDuration ? Math.round(inner.msDuration / 1000) : undefined };
        } catch (e) {
          return { success: true, dataUrl: pathStr, duration: inner.msDuration ? Math.round(inner.msDuration / 1000) : undefined };
        }
      }
    }

    // Fallback: try to stringify useful payload
    try {
      return { success: true, dataUrl: JSON.stringify(inner), duration: inner.msDuration ? Math.round(inner.msDuration / 1000) : undefined };
    } catch (e) {
      return { success: false, error: 'Unable to normalize native recorder result' };
    }
  } catch (err: any) {
    return { success: false, error: err?.message || String(err) };
  }
}

// Notes for maintainers (not executed):
// - To enable robust native recording on Android, install a Capacitor plugin such as
//   capacitor-community/voice-recorder or implement a native Recorder that exposes start/stop and returns a base64 audio file or path.
// - After installing a native plugin, modify this module to call the plugin when cap.isNativePlatform() is true.
// - Ensure Android manifest contains <uses-permission android:name="android.permission.RECORD_AUDIO" /> and runtime permission request flow.
