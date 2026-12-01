// Read a bill: from the text on a photo, find who it's from, how much, and by when.
// Indian bills mostly: dd/mm/yyyy dates, ₹ / Rs. amounts, "Due date", "Last date for payment" and the like.
const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, sept: 8, oct: 9, nov: 10, dec: 11 };
const BILLERS = [
  ["BESCOM", /\bbescom\b/i], ["BWSSB", /\bbwssb\b/i], ["MSEDCL", /\bmsedcl|mahavitaran/i], ["TANGEDCO", /\btangedco|tneb\b/i],
  ["Tata Power", /tata\s*power/i], ["Adani Electricity", /adani\s*electricity/i], ["BSES", /\bbses\b/i], ["CESC", /\bcesc\b/i],
  ["KSEB", /\bkseb\b/i], ["Airtel", /\bairtel\b/i], ["Jio", /\bjio\b/i], ["Vi", /\bvodafone|\bvi\s+postpaid/i], ["BSNL", /\bbsnl\b/i],
  ["ACT Fibernet", /\bact\s*fibernet\b/i], ["Hathway", /\bhathway\b/i], ["Tata Play", /tata\s*(play|sky)/i],
  ["Indane", /\bindane\b/i], ["HP Gas", /\bhp\s*gas\b/i], ["Bharat Gas", /bharat\s*gas/i], ["Mahanagar Gas", /mahanagar\s*gas/i],
  ["LIC", /\blic\b|life insurance corporation/i], ["HDFC", /\bhdfc\b/i], ["ICICI", /\bicici\b/i], ["SBI", /\bsbi\b|state bank/i],
  ["Axis", /\baxis\s*bank\b/i], ["Kotak", /\bkotak\b/i], ["Bajaj", /\bbajaj\b/i], ["Star Health", /star\s*health/i], ["Niva Bupa", /niva\s*bupa/i],
];
const DUE_WORDS = /(due\s*date|due\s*on|pay(?:ment)?\s*(?:by|before)|last\s*date(?:\s*(?:of|for)\s*payment)?|payment\s*due|bill\s*due|renewal\s*date|expiry\s*date|expires?\s*on|valid\s*(?:till|upto|until)|premium\s*due|date\s*of\s*expiry)/i;
const AMT_WORDS = /(amount\s*payable|net\s*payable|total\s*(?:amount\s*)?(?:due|payable)|amount\s*due|bill\s*amount|total\s*amount|grand\s*total|premium(?:\s*amount)?|pay\s*amount|outstanding)/i;
const RENEW = /(insurance|policy|premium|renewal|expiry|subscription|licen[cs]e)/i;

function dateIn(s, now) {
  const yfix = (y) => (y < 100 ? 2000 + y : y);
  let m;
  const out = [];
  const re1 = /\b(\d{1,2})[\/\-.](\d{1,2})[\/\-.](\d{2,4})\b/g; // 12/12/2026 (day first)
  while ((m = re1.exec(s))) { const d = +m[1], mo = +m[2] - 1, y = yfix(+m[3]); if (d <= 31 && mo >= 0 && mo < 12) out.push([m.index, new Date(y, mo, d)]); }
  const re2 = /\b(\d{1,2})(?:st|nd|rd|th)?[\s\-.\/]*([a-z]{3,9})[\s\-.,\/]*(\d{2,4})\b/gi; // 12 Dec 2026, 12-Dec-26
  while ((m = re2.exec(s))) { const mo = MON[m[2].toLowerCase().slice(0, m[2].toLowerCase().startsWith("sept") ? 4 : 3)]; if (mo != null) out.push([m.index, new Date(yfix(+m[3]), mo, +m[1])]); }
  const re3 = /\b([a-z]{3,9})[\s\-.]*(\d{1,2})(?:st|nd|rd|th)?,?[\s\-.]*(\d{4})\b/gi; // Dec 12, 2026
  while ((m = re3.exec(s))) { const mo = MON[m[1].toLowerCase().slice(0, 3)]; if (mo != null) out.push([m.index, new Date(+m[3], mo, +m[2])]); }
  return out.filter(([, d]) => !isNaN(d) && d.getFullYear() > 2000 && Math.abs(d - now) < 400 * 864e5).sort((a, b) => a[0] - b[0]).map(([, d]) => d);
}
function money(s) {
  const out = [];
  const re = /(?:₹|rs\.?|inr)?\s*(\d{1,3}(?:,\d{2,3})+|\d+)(?:\.(\d{1,2}))?(?!\s*(?:%|kwh|units|gb|mb|days|\/))/gi;
  let m;
  while ((m = re.exec(s))) {
    const hasCur = /₹|rs|inr/i.test(m[0]), raw = m[1].replace(/,/g, ""), v = +raw + (m[2] ? +("0." + m[2]) : 0);
    if (raw.length > 7 || (!hasCur && !m[2] && !m[1].includes(","))) continue; // account numbers, plain counts
    out.push(v);
  }
  return out;
}
export function parseBill(text, now = new Date()) {
  const lines = String(text || "").split(/\n+/).map((l) => l.trim()).filter(Boolean), all = lines.join("\n");
  // who it's from
  let biller = null;
  for (const [name, re] of BILLERS) if (re.test(all)) { biller = name; break; }
  if (!biller) {
    const top = lines.slice(0, 6).find((l) => /[a-z]{3}/i.test(l) && l.length <= 40 && !/bill|invoice|statement|receipt|tax|page|date|no\.?|number|customer|account/i.test(l));
    if (top) biller = top.replace(/[^\p{L}\p{N}&.\s-]/gu, "").replace(/\s+/g, " ").trim().split(" ").slice(0, 3).join(" ");
  }
  // by when: a date on a "due" line (or the line after it), else the latest date ahead of today
  let due = null;
  for (let i = 0; i < lines.length && !due; i++) if (DUE_WORDS.test(lines[i])) {
    const d = dateIn(lines[i].replace(/^[^:]*?(?=\d|jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)/i, (h) => (DUE_WORDS.test(h) ? " " : h)), now)[0] || dateIn(lines[i + 1] || "", now)[0];
    if (d) due = d;
  }
  if (!due) { const ahead = dateIn(all, now).filter((d) => d >= new Date(now.getFullYear(), now.getMonth(), now.getDate())); if (ahead.length) due = ahead.sort((a, b) => b - a)[0]; }
  // how much: a number on an "amount payable" line (or the line after), else the biggest ₹ amount
  let amount = null;
  for (let i = 0; i < lines.length && amount == null; i++) if (AMT_WORDS.test(lines[i])) {
    const v = money(lines[i].replace(AMT_WORDS, " "))[0] ?? money(lines[i + 1] || "")[0];
    if (v != null && v > 0) amount = v;
  }
  if (amount == null) { const cur = []; const re = /(?:₹|rs\.?|inr)\s*([\d,]+(?:\.\d{1,2})?)/gi; let m; while ((m = re.exec(all))) cur.push(+m[1].replace(/,/g, "")); if (cur.length) amount = Math.max(...cur); }
  const renew = RENEW.test(all) && !/electricity|power|water|broadband|postpaid|mobile/i.test(all);
  return { biller, amount, due, renew };
}
// The quick-add phrase for it, and when to be reminded: 2 days before the last date, at 10am.
export function billTask(b, now = new Date()) {
  const fmt = (d) => `${d.getDate()} ${["jan","feb","mar","apr","may","jun","jul","aug","sep","oct","nov","dec"][d.getMonth()]}`;
  const amt = b.amount != null ? ` ₹${b.amount.toLocaleString("en-IN", { maximumFractionDigits: 2 })}` : "";
  const who = b.biller || "policy";
  let when = "", note = "";
  if (b.due) {
    const t0 = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    let r = new Date(b.due.getFullYear(), b.due.getMonth(), b.due.getDate() - 2, 10);
    if (r < now) r = b.due >= t0 ? new Date(b.due.getFullYear(), b.due.getMonth(), b.due.getDate(), 10) : null;
    if (r && r < now) r = null; // already past 10am on the last day: leave the time to the person
    when = r ? ` ${fmt(r)} 10am` : b.due >= t0 ? " today" : "";
    note = `Last date ${b.due.toLocaleDateString("en-IN", { day: "numeric", month: "short", year: "numeric" })}${amt ? ` ·${amt}` : ""}. Read from a photo of the bill.`;
  }
  // "Pay the BESCOM bill", not "Pay BESCOM": quick-add would read a name after "pay" as a person to pay
  return { phrase: `${b.renew ? `Renew ${who}` : `Pay the ${b.biller ? b.biller + " bill" : "bill"}`}${amt}${when} #Bills`, note };
}
