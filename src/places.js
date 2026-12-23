// "Remind me when I get there". Saved places live in prefs: [{ id, name, lat, lng, r }].
// A task with t.place = a place id becomes a geofence the phone watches, even with the app closed.
import { isNative, platform } from "./platform.js";
import { pref, setPref } from "./prefs.js";

const on = isNative && platform === "android";
let P = null, lastSig = "";
async function plugin() { if (!P) { const { registerPlugin } = await import("@capacitor/core"); P = registerPlugin("DDPlace"); } return [P]; }

export const placesOn = () => on;
export const places = () => pref("places") || [];
export const placeById = (id) => places().find((p) => p.id === id) || null;
export const placeByName = (name) => { const n = String(name).toLowerCase().replace(/[-_]/g, " "); return places().find((p) => p.name.toLowerCase() === n) || null; };

const within = (p, ms, msg) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error(msg)), ms))]);
const geo = async () => [(await import("@capacitor/geolocation")).Geolocation];

// Whether reminders can fire with the app closed ("granted" = Allow all the time). Never waits more than 5s.
export async function placeAccess() { return (await placeStatus()).state; }
// { state: "denied" | "foreground" | "granted", services: phone Location switch on? }
export async function placeStatus() { if (!on) return { state: "unsupported", services: false }; try { return await within((await plugin())[0].access(), 5000, "slow"); } catch { return { state: "denied", services: true }; } }
export async function openLocationSettings() { try { await within((await plugin())[0].openLocation(), 5000, "slow"); } catch {} }
const fail = (msg, code) => Object.assign(new Error(msg), { code });
const OFF = "Location is switched off on this phone. Turn it on, then try again.";
export async function openPlaceSettings() { try { await within((await plugin())[0].openSettings(), 5000, "slow"); } catch {} }

// Where the phone is now, using Capacitor's own location plugin. Every step has a time limit, so it can't hang.
async function hereNow(step) {
  // The location plugin refuses even to ask for permission while the phone's Location switch is off, so check that first.
  const st = await placeStatus();
  if (!st.services) throw fail(OFF, "off");
  const [G] = await geo();
  if (st.state === "denied") {
    step && step("Allow location…");
    let perm;
    try { perm = await within(G.requestPermissions({ permissions: ["location", "coarseLocation"] }), 60000, "No answer to the location question."); }
    catch (e) { if (/not enabled/i.test((e && e.message) || "")) throw fail(OFF, "off"); throw fail("Allow location for Done & Dusted in the phone's settings, then try again.", "perm"); }
    if (perm.location !== "granted" && perm.coarseLocation !== "granted") throw fail("Location is blocked for Done & Dusted. In the app's settings, set Location to 'Allow only while using the app', then try again.", "perm");
  }
  step && step("Finding where you are…");
  const off = (e) => /not enabled|disabled|location services/i.test((e && e.message) || "");
  try {
    return (await within(G.getCurrentPosition({ enableHighAccuracy: true, timeout: 12000, maximumAge: 120000 }), 15000, "slow")).coords;
  } catch (e) {
    if (off(e)) throw fail(OFF, "off");
    try { return (await within(G.getCurrentPosition({ enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 }), 12000, "slow")).coords; }
    catch (e2) { throw off(e2) ? fail(OFF, "off") : fail("Couldn't find where you are. Try near a window, or outdoors.", "fix"); }
  }
}

// Save where the phone is now under a name; replaces a place with the same name.
export async function saveHere(name, step) {
  const c = await hereNow(step);
  const nm = String(name).trim().replace(/\s+/g, " ").slice(0, 30) || "Here";
  const list = places().filter((p) => p.name.toLowerCase() !== nm.toLowerCase());
  const p = { id: "pl" + Date.now().toString(36), name: nm, lat: c.latitude, lng: c.longitude, r: 150 };
  setPref("places", [...list, p]);
  return { place: p, state: await placeAccess() };
}
export function removePlace(id) { setPref("places", places().filter((p) => p.id !== id)); }

// Tell the phone which places to watch: every open task with a place. Skipped when nothing changed.
export async function syncPlaces(tasks) {
  if (!on) return null;
  const fences = tasks.filter((t) => !t.done && t.place).map((t) => { const p = placeById(t.place); return p && { id: t.id, lat: p.lat, lng: p.lng, radius: p.r || 150, title: t.title, place: p.name }; }).filter(Boolean);
  const sig = JSON.stringify(fences);
  if (sig === lastSig) return null;
  lastSig = sig;
  try { return await (await plugin())[0].sync({ fences }); } catch { lastSig = ""; return null; }
}
