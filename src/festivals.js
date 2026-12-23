// Festival prep: a week before a big festival, Dusty offers a ready checklist to add in one tap.
// Each item is days-before-the-festival; anything that would fall in the past lands today or tomorrow instead.
import { holidaysAhead } from "./holidays.js";

const LISTS = [
  [/diwali|deepavali/i, "🪔", [["Diwali cleaning: one room a day", 7], ["Buy diyas, rangoli colours and lights", 5], ["Buy gifts for family", 4], ["Order sweets and dry fruits", 3], ["Get Lakshmi puja items", 2]]],
  [/christmas$/i, "🎄", [["Buy Christmas gifts", 5], ["Put up the tree and lights", 3], ["Order the plum cake", 3], ["Plan Christmas lunch", 2]]],
  [/sankranti|pongal/i, "🌾", [["Buy new clothes", 5], ["Clean and decorate the house", 3], ["Buy sugarcane and ellu-bella / til-gud", 2], ["Plan the festival lunch", 1]]],
  [/ugadi|gudi padwa/i, "🌿", [["Buy new clothes", 5], ["Clean the house", 3], ["Buy mango leaves and neem flowers", 1], ["Make bevu-bella", 1]]],
  [/^holi$/i, "🎨", [["Buy colours and pichkaris", 3], ["Order gujiya and sweets", 2], ["Keep old clothes ready", 1]]],
  [/ganesh chaturthi/i, "🐘", [["Book the Ganesha idol", 6], ["Buy puja items and modak ingredients", 2], ["Decorate the puja corner", 1]]],
  [/raksha bandhan/i, "🧵", [["Courier rakhis to family far away", 6], ["Buy rakhis", 4], ["Buy gifts", 3]]],
  [/onam/i, "🌼", [["Buy new clothes", 5], ["Order the Onam sadya", 4], ["Buy flowers for the pookalam", 1]]],
  [/dussehra|durga ashtami/i, "🪷", [["Set up the golu / puja", 4], ["Buy flowers and puja items", 2], ["Order sweets", 1]]],
  [/id-ul-fitr|bakrid/i, "🌙", [["Buy new clothes", 5], ["Plan the Eid feast", 2], ["Keep eidi ready for the kids", 1]]],
];

// The next festival with a list, within 7 days, that hasn't been added or waved off: or null.
export function festivalPrep(now, handled = {}) {
  for (const h of holidaysAhead(now, 7)) {
    const l = LISTS.find(([re]) => h.name.split(" · ").some((n) => re.test(n.trim())));
    if (!l) continue;
    const k = `${h.date}`;
    if (handled[k]) continue;
    const [, icon, items] = l;
    const name = h.name.split(" · ")[0], days = Math.round((h.date - new Date(now).setHours(0, 0, 0, 0)) / 864e5);
    const t0 = new Date(now); t0.setHours(0, 0, 0, 0);
    const list = items.map(([title, before]) => {
      let d = new Date(h.date); d.setDate(d.getDate() - before); d.setHours(10, 0, 0, 0);
      if (d.getTime() < now) { d = new Date(now); d.setHours(d.getHours() < 19 ? 19 : 21, 0, 0, 0); } // past already: this evening
      if (d.getTime() >= h.date + 864e5) d = new Date(h.date); // never after the day itself
      return { title, due: d.getTime() };
    });
    if (h.off) { const d = new Date(h.date); d.setDate(d.getDate() - 1); d.setHours(10, 0, 0, 0); if (d.getTime() > now) list.push({ title: `Banks are shut on ${name}: finish bank work`, due: d.getTime() }); }
    return { key: k, name, icon, date: h.date, days, items: list };
  }
  return null;
}
