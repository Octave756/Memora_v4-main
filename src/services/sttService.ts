// Simple STT uploader service.
// Expects a server endpoint that accepts JSON { audioBase64: string, filename?: string }
// and returns { transcript: string }.

async function arrayBufferToBase64(buffer: ArrayBuffer) {
  let binary = '';
  const bytes = new Uint8Array(buffer);
  const chunkSize = 0x8000;
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, i + chunkSize);
    binary += String.fromCharCode.apply(null, Array.from(slice));
  }
  return btoa(binary);
}

export async function transcribeFromDataUrl(dataUrl: string, filename = 'recording.wav'): Promise<{ success: boolean; transcript?: string; error?: string }> {
  try {
    const STT_URL = (import.meta as any).env?.VITE_STT_API_URL;
    if (!STT_URL) return { success: false, error: 'No STT endpoint configured (VITE_STT_API_URL)' };

    let audioBase64: string | null = null;

    if (dataUrl.startsWith('data:')) {
      const comma = dataUrl.indexOf(',');
      audioBase64 = dataUrl.slice(comma + 1);
    } else {
      // fetch the file (could be convertFileSrc URL or object URL)
      const res = await fetch(dataUrl);
      if (!res.ok) return { success: false, error: `Failed to fetch audio: ${res.status}` };
      const buffer = await res.arrayBuffer();
      audioBase64 = await arrayBufferToBase64(buffer);
    }

    const body = JSON.stringify({ audioBase64, filename });
    const r = await fetch(STT_URL, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body, });
    if (!r.ok) return { success: false, error: `STT server error: ${r.status}` };
    const json = await r.json();
    if (!json || typeof json.transcript !== 'string') return { success: false, error: 'Invalid STT response' };
    return { success: true, transcript: json.transcript };
  } catch (e: any) {
    return { success: false, error: e?.message || String(e) };
  }
}

export default { transcribeFromDataUrl };
