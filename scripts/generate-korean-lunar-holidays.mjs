import { writeFileSync } from "node:fs";

// Run with full-ICU Node. Only the three regular lunar holidays are calendar
// data. The rules for holiday spans and substitutes live in korean-business-day.ts.
const lunar = new Intl.DateTimeFormat("en-US-u-ca-dangi", {
  calendar: "dangi",
  numberingSystem: "latn",
  timeZone: "Asia/Seoul",
  month: "numeric",
  day: "numeric",
});
if (lunar.resolvedOptions().calendar !== "dangi") throw new Error("Dangi calendar required");

const holidayKeys = ["1/1", "4/8", "8/15"];
const patterns = [];
const patternIds = new Map();
const years = [];

for (let year = 1; year <= 9999; year++) {
  const cursor = new Date(String(year).padStart(4, "0") + "-01-01T00:00:00Z");
  const dates = new Map();
  while (cursor.getUTCFullYear() === year) {
    const parts = lunar.formatToParts(cursor);
    // Normalize "01" and "1". A leap month such as "4bis" remains distinct.
    const month = Number(parts.find((part) => part.type === "month").value);
    const day = Number(parts.find((part) => part.type === "day").value);
    const key = month + "/" + day;
    if (holidayKeys.includes(key)) {
      if (dates.has(key)) throw new Error("Duplicate lunar holiday " + key + " in " + year);
      dates.set(key, cursor.toISOString().slice(5, 10));
    }
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  if (dates.size !== holidayKeys.length) throw new Error("Missing lunar holiday in " + year);
  const pattern = holidayKeys.map((key) => dates.get(key));
  const signature = JSON.stringify(pattern);
  if (!patternIds.has(signature)) {
    patternIds.set(signature, patterns.length);
    patterns.push(signature);
  }
  years.push(patternIds.get(signature));
}

// Each year indexes a repeated (Seollal, Buddha's Birthday, Chuseok) triplet.
const yearLines = [];
for (let i = 0; i < years.length; i += 50) yearLines.push(years.slice(i, i + 50).join(", "));
const output = [
  "{", '  "patterns": [', "    " + patterns.join(",\n    "), "  ],",
  '  "years": [', "    " + yearLines.join(",\n    "), "  ]", "}", "",
].join("\n");
writeFileSync(new URL("../src/lib/korean-lunar-holidays.json", import.meta.url), output);
