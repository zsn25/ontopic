// Which flag belongs to a team or player. Flags are in public/flags, named by country code ("in", "gb-eng").

const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const LETTERS = [..."ABCDEFGHIJKLMNOPQRSTUVWXYZ"];
const BY_NAME = new Map<string, string>(LETTERS.flatMap((a) => LETTERS.flatMap((b) => {
  const name = names.of(a + b);
  return name && !/^(AC|AN|BU|CP|CQ|CS|DD|DG|DY|EA|EU|EZ|FX|HV|IC|NH|QO|RH|SU|TA|TP|UK|UN|VD|XA|XB|YD|YU|ZR)$/.test(a + b) ? [[name.toLowerCase(), (a + b).toLowerCase()] as [string, string]] : [];
})));
// Sport uses some names and teams of its own.
const ALSO: Record<string, string> = {
  england: "gb-eng", scotland: "gb-sct", wales: "gb-wls", "northern ireland": "gb-nir", "great britain": "gb", usa: "us", turkey: "tr", türkiye: "tr", "ivory coast": "ci", "congo dr": "cd", "dr congo": "cd", congo: "cg",
  "bosnia-herzegovina": "ba", "bosnia and herzegovina": "ba", "hong kong": "hk", macau: "mo", palestine: "ps", myanmar: "mm", "chinese taipei": "tw", "republic of ireland": "ie", "czech republic": "cz", "china pr": "cn", "south korea": "kr", uae: "ae",
  "trinidad and tobago": "tt", "cape verde": "cv", "antigua and barbuda": "ag", "korea republic": "kr", "ir iran": "ir",
};
/** The three letters used in sport, where they are not in the flag's own code. */
const SPORT_CODES: Record<string, string> = {
  AFG: "af", ALG: "dz", ARG: "ar", ARM: "am", AUS: "au", AUT: "at", AZE: "az", BAN: "bd", BEL: "be", BIH: "ba", BLR: "by", BOL: "bo", BRA: "br", BUL: "bg", CAN: "ca", CHI: "cl", CHN: "cn", COL: "co", CRO: "hr", CYP: "cy", CZE: "cz",
  DEN: "dk", ECU: "ec", EGY: "eg", ENG: "gb-eng", ESP: "es", EST: "ee", FIN: "fi", FRA: "fr", GBR: "gb", GEO: "ge", GER: "de", GRE: "gr", HKG: "hk", HUN: "hu", INA: "id", IND: "in", IRI: "ir", IRL: "ie", IRE: "ie", ISR: "il", ITA: "it", JPN: "jp",
  KAZ: "kz", KEN: "ke", KOR: "kr", LAT: "lv", LTU: "lt", LUX: "lu", MAR: "ma", MAS: "my", MEX: "mx", MDA: "md", MON: "mc", NED: "nl", NEP: "np", NGR: "ng", NOR: "no", NZL: "nz", OMA: "om", PAK: "pk", PAR: "py", PER: "pe", PHI: "ph", POL: "pl", POR: "pt",
  ROU: "ro", RSA: "za", SCO: "gb-sct", SGP: "sg", SLO: "si", SRB: "rs", SRI: "lk", SUI: "ch", SVK: "sk", SWE: "se", THA: "th", TPE: "tw", TUN: "tn", TUR: "tr", UAE: "ae", UKR: "ua", URU: "uy", USA: "us", UZB: "uz", VEN: "ve", VIE: "vn", WAL: "gb-wls", ZIM: "zw",
};
const nameOfCode = new Map([...BY_NAME].map(([name, code]) => [code, name]));

/** "South Africa Women", "USA" or "GER" -> "za", "us", "de". Undefined for a club, or for the West Indies, who have no flag. */
export function flagOf(team: string): string | undefined {
  const name = team.replace(/ (women|men)$/i, "").trim();
  return ALSO[name.toLowerCase()] ?? BY_NAME.get(name.toLowerCase()) ?? SPORT_CODES[name];
}

/** "GER" -> "Germany". */
export function countryOf(code: string): string {
  const flag = SPORT_CODES[code];
  if (!flag) return code;
  const own: Record<string, string> = { "gb-eng": "England", "gb-sct": "Scotland", "gb-wls": "Wales", gb: "Great Britain", us: "United States", tw: "Chinese Taipei", tr: "Turkey", hk: "Hong Kong" };
  return own[flag] ?? (nameOfCode.get(flag) ?? code).replace(/(^|[\s-])\p{L}/gu, (c) => c.toUpperCase());
}
