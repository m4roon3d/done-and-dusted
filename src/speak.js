// Read things aloud: the phone's own voice in the app (Android's text-to-speech), the browser's voice on the web.
import { isNative } from "./platform.js";
let P = null;
async function plugin() {
  if (!P) { const { registerPlugin } = await import("@capacitor/core"); P = registerPlugin("DDSpeak"); }
  return [P];
}
export async function speak(text) {
  if (!text) return;
  try {
    if (isNative) { await (await plugin())[0].speak({ text }); return; }
    if (!("speechSynthesis" in window)) return;
    speechSynthesis.cancel();
    const u = new SpeechSynthesisUtterance(text);
    u.lang = "en-IN"; u.rate = 0.92;
    speechSynthesis.speak(u);
  } catch { /* no voice on this device: stay quiet */ }
}
export async function hush() {
  try { if (isNative) await (await plugin())[0].stop(); else window.speechSynthesis?.cancel(); } catch {}
}
