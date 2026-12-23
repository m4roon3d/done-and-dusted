// "Remind me when I get there". Saved places live in prefs: [{ id, name, lat, lng, r }].
// A task with t.place = a place id becomes a geofence the phone watches, even with the app closed.
import { isNative, platform } from "./platform.js";
import { pref, setPref } from "./prefs.js";

const on = isNative && platform === "android";
let P = null, lastSig = "";
async function plugin() { if (!P) { const { registerPlugin } = await import("@capacitor/core"); P = registerPlugin("DDPlace"); } return P; }

export const placesOn = () => on;
export const places = () => pref("places") || [];
export const placeById = (id) => places().find((p) => p.id === id) || null;
export const placeByName = (name) => { const n = String(name).toLowerCase().replace(/[-_]/g, " "); return places().find((p) => p.name.toLowerCase() === n) || null; };

export async function placeAccess() { if (!on) return "unsupported"; try { return (await (await plugin()).access()).state; } catch { return "denied"; } }
export async function askPlaceAccess() { if (!on) return "unsupported"; try { return (await (await plugin()).ask()).state; } catch { return "denied"; } }
export async function openPlaceSettings() { try { await (await plugin()).openSettings(); } catch {} }
const within = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg)), ms))]);

// Save where the phone is now under a name; replaces a place with the same name.
export async function saveHere(name) {
  const st = await askPlaceAccess();
  if (st === "denied") throw new Error("Allow location for Done & Dusted to save places.");
  const h = await within((await plugin()).here(), 20000, "Couldn't find where you are. Try near a window, or outdoors.");
  const nm = String(name).trim().replace(/\s+/g, " ").slice(0, 30) || "Here";
  const list = places().filter((p) => p.name.toLowerCase() !== nm.toLowerCase());
  const p = { id: "pl" + Date.now().toString(36), name: nm, lat: h.lat, lng: h.lng, r: 150 };
  setPref("places", [...list, p]);
  return { place: p, state: st };
}
export function removePlace(id) { setPref("places", places().filter((p) => p.id !== id)); }

// Tell the phone which places to watch: every open task with a place. Skipped when nothing changed.
export async function syncPlaces(tasks) {
  if (!on) return null;
  const fences = tasks.filter((t) => !t.done && t.place).map((t) => { const p = placeById(t.place); return p && { id: t.id, lat: p.lat, lng: p.lng, radius: p.r || 150, title: t.title, place: p.name }; }).filter(Boolean);
  const sig = JSON.stringify(fences);
  if (sig === lastSig) return null;
  lastSig = sig;
  try { return await (await plugin()).sync({ fences }); } catch { lastSig = ""; return null; }
}
