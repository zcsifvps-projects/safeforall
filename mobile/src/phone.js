// Phone numbers: pick a country code, type the number with spaces as you go, and always store it
// in full international form (+260977951539) so SMS goes to the right place.
export const COUNTRIES = [
  { c: "ZM", n: "Zambia", d: "260", p: [2, 3, 4] }, { c: "ZW", n: "Zimbabwe", d: "263", p: [2, 3, 4] }, { c: "MW", n: "Malawi", d: "265", p: [3, 3, 3] },
  { c: "TZ", n: "Tanzania", d: "255", p: [3, 3, 3] }, { c: "CD", n: "DR Congo", d: "243", p: [3, 3, 3] }, { c: "MZ", n: "Mozambique", d: "258", p: [2, 3, 4] },
  { c: "AO", n: "Angola", d: "244", p: [3, 3, 3] }, { c: "NA", n: "Namibia", d: "264", p: [2, 3, 4] }, { c: "BW", n: "Botswana", d: "267", p: [2, 3, 3] },
  { c: "ZA", n: "South Africa", d: "27", p: [2, 3, 4] }, { c: "KE", n: "Kenya", d: "254", p: [3, 3, 3] }, { c: "UG", n: "Uganda", d: "256", p: [3, 3, 3] },
  { c: "RW", n: "Rwanda", d: "250", p: [3, 3, 3] }, { c: "NG", n: "Nigeria", d: "234", p: [3, 3, 4] }, { c: "GH", n: "Ghana", d: "233", p: [2, 3, 4] },
  { c: "GB", n: "United Kingdom", d: "44", p: [4, 6] }, { c: "US", n: "United States / Canada", d: "1", p: [3, 3, 4] }, { c: "IN", n: "India", d: "91", p: [5, 5] },
  { c: "AE", n: "United Arab Emirates", d: "971", p: [2, 3, 4] }, { c: "CN", n: "China", d: "86", p: [3, 4, 4] },
];
export const DEFAULT_COUNTRY = COUNTRIES[0];

export function formatNational(digits, country = DEFAULT_COUNTRY) {
  const d = String(digits || "").replace(/\D/g, "");
  const out = []; let i = 0;
  for (const len of country.p) { if (i >= d.length) break; out.push(d.slice(i, i + len)); i += len; }
  if (i < d.length) out.push(d.slice(i));
  return out.join(" ");
}
// Drop a leading 0 (people type 0977…) and keep digits only.
export const cleanNational = (v, country = DEFAULT_COUNTRY) => { let d = String(v || "").replace(/\D/g, ""); if (d.startsWith(country.d)) d = d.slice(country.d.length); return d.replace(/^0+/, "").slice(0, 12); };
export const toE164 = (country, national) => { const d = cleanNational(national, country); return d ? `+${country.d}${d}` : ""; };
export const isValidPhone = (country, national) => { const d = cleanNational(national, country); return country.c === "ZM" ? d.length === 9 : d.length >= 6 && d.length <= 12; };

// "+260977951539" or "0977951539" -> { country, national }
export function parsePhone(value) {
  const raw = String(value || "").trim(); const digits = raw.replace(/[^\d]/g, "");
  if (!digits) return { country: DEFAULT_COUNTRY, national: "" };
  if (raw.startsWith("+") || digits.length > 10) {
    const hit = [...COUNTRIES].sort((a, b) => b.d.length - a.d.length).find((c) => digits.startsWith(c.d));
    if (hit) return { country: hit, national: digits.slice(hit.d.length) };
  }
  return { country: DEFAULT_COUNTRY, national: digits.replace(/^0+/, "") };
}
// "+260 97 795 1539", for showing a stored number.
export const prettyPhone = (value) => { const { country, national } = parsePhone(value); return national ? `+${country.d} ${formatNational(national, country)}` : String(value || ""); };
