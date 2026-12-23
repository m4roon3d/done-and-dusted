// Automatic backup: once a week the Android app quietly saves a copy of every task to
// Documents/Done & Dusted on the phone, keeping the last 4. On the web the browser can't
// write files on its own, so the web keeps the "Save a backup" button only.
import { isNative } from "./platform.js";
import { makeBackup } from "./store.js";
import { pref, setPref } from "./prefs.js";

export const AUTO_DIR = "Done & Dusted";
const WEEK = 7 * 864e5, KEEP = 4;
let running = false;

async function fs() { return import("@capacitor/filesystem"); }

// Where the copies go: the phone's shared Documents folder (survives uninstalling the app);
// if the phone won't allow that, the app's own folder (still helps undo a mistake).
async function target() {
  const { Filesystem, Directory } = await fs();
  for (const directory of [Directory.Documents, Directory.Data]) {
    try {
      await Filesystem.mkdir({ path: AUTO_DIR, directory, recursive: true }).catch((e) => { if (!/exist/i.test(e?.message || "")) throw e; });
      return directory;
    } catch { /* try the next place */ }
  }
  return null;
}

export const autoOn = () => isNative && pref("autoBackup") !== false;

// Run on start and on resume; does nothing unless a week has passed (or force).
export async function autoBackup({ force = false, cap } = {}) {
  if (!autoOn() || running) return null;
  const last = pref("autoBackedUp") || 0;
  if (!force && Date.now() - last < WEEK) return null;
  running = true;
  try {
    const data = await makeBackup({ cap });
    if (!data.count) return null;
    const { Filesystem, Encoding } = await fs();
    const directory = await target();
    if (!directory) throw new Error("No place to save it");
    const d = new Date(), p = (x) => String(x).padStart(2, "0");
    const name = `backup-${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}.json`;
    await Filesystem.writeFile({ path: `${AUTO_DIR}/${name}`, data: JSON.stringify(data), directory, encoding: Encoding.UTF8 });
    // keep the newest few
    const { files } = await Filesystem.readdir({ path: AUTO_DIR, directory });
    const ours = files.map((f) => (typeof f === "string" ? f : f.name)).filter((n) => /^backup-\d{4}-\d\d-\d\d\.json$/.test(n)).sort().reverse();
    for (const old of ours.slice(KEEP)) await Filesystem.deleteFile({ path: `${AUTO_DIR}/${old}`, directory }).catch(() => {});
    setPref("autoBackedUp", Date.now()); setPref("autoBackupWhere", directory);
    return { name, count: data.count, directory };
  } catch (e) {
    setPref("autoBackupError", String(e?.message || e).slice(0, 120));
    return null;
  } finally { running = false; }
}

// The automatic backups on this phone, newest first: [{ name, date }]
export async function listAutoBackups() {
  if (!isNative) return [];
  const { Filesystem, Directory } = await fs();
  const out = [];
  for (const directory of [Directory.Documents, Directory.Data]) {
    try {
      const { files } = await Filesystem.readdir({ path: AUTO_DIR, directory });
      for (const f of files) {
        const name = typeof f === "string" ? f : f.name, m = name.match(/^backup-(\d{4})-(\d\d)-(\d\d)\.json$/);
        if (m) out.push({ name, directory, date: new Date(+m[1], +m[2] - 1, +m[3]) });
      }
    } catch { /* folder not there */ }
  }
  return out.sort((a, b) => b.date - a.date);
}
export async function readAutoBackup(b) {
  const { Filesystem, Encoding } = await fs();
  const r = await Filesystem.readFile({ path: `${AUTO_DIR}/${b.name}`, directory: b.directory, encoding: Encoding.UTF8 });
  return typeof r.data === "string" ? r.data : await r.data.text();
}
