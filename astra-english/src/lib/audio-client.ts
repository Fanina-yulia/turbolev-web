/** Recording MIME type for this browser: Safari/iOS records AAC in mp4, the rest webm/opus. */
export function pickMime(ua?: string): string {
  const agent = ua ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  const isSafari =
    /iphone|ipad|ipod/i.test(agent) || (/safari/i.test(agent) && !/chrome|chromium|crios|android/i.test(agent));
  return isSafari ? "audio/mp4" : "audio/webm";
}

/** Encode mono Float32 PCM (from the VAD) as a 16-bit WAV blob for upload. */
export function floatTo16BitWav(samples: Float32Array, sampleRate: number): Blob {
  const dataLen = samples.length * 2;
  const buf = new ArrayBuffer(44 + dataLen);
  const view = new DataView(buf);

  const writeAscii = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i));
  };

  writeAscii(0, "RIFF");
  view.setUint32(4, 36 + dataLen, true);
  writeAscii(8, "WAVE");
  writeAscii(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(36, "data");
  view.setUint32(40, dataLen, true);

  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * 2, s < 0 ? Math.round(s * 32768) : Math.round(s * 32767), true);
  }

  return new Blob([buf], { type: "audio/wav" });
}

/** Decode a base64 audio payload into an object URL for an <audio> element. */
export function base64ToUrl(b64: string, mime = "audio/mpeg"): string {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  return URL.createObjectURL(new Blob([bytes], { type: mime }));
}
