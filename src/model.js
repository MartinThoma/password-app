// The password generator's logic, without DOM access, so `node --test` covers it (PWA standards
// ARCH-06): settings, the character pool, unbiased random generation and the entropy estimate.
//
// Why generation works this way:
// - Randomness comes only from crypto.getRandomValues. A random index is drawn with rejection
//   sampling, because `value % n` alone would make the first characters of the pool more likely.
// - "Use each selected type at least once" regenerates the whole password until it qualifies,
//   instead of inserting one character of each type and shuffling. Every qualifying password is
//   then equally likely, so the entropy is exactly log2(number of qualifying passwords).

export const MIN_LENGTH = 4;
export const MAX_LENGTH = 128;

/** Characters that are easy to confuse in many fonts. */
export const LOOK_ALIKES = "Il1|O0o";

/** The default symbols: ASCII punctuation without quotes, backslash and backtick, which some
 * sites and command lines handle badly. The user can edit the set. */
export const DEFAULT_SYMBOLS = "!#$%&()*+,-./:;<=>?@[]^_{|}~";

/** Guesses per second assumed for the time-to-crack estimate: an offline attack on a fast hash
 * with a rack of GPUs. */
export const GUESSES_PER_SECOND = 1e11;

/** Graphics cards in the cracking rig that HASH_SPEEDS assumes. */
export const RIG_GPUS = 8;

/**
 * How fast a rig of RIG_GPUS RTX 5090 cards guesses passwords stored with common hashes, fastest
 * first. Single-card speeds are from hashcat v6.2.6 benchmarks (`hashcat -b`, February 2025):
 * https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c
 * The benchmark runs slow hashes at a low cost setting; their speed is scaled linearly to the
 * named setting (bcrypt: cost 5 = 2^5 rounds in the benchmark; PBKDF2: 1000 iterations, which
 * hashcat prints as 999, as it prints WPA2's 4096 as 4095).
 */
export const HASH_SPEEDS = [
  { name: "NTLM", use: "Windows accounts", perGpu: 340.1e9 },
  { name: "MD5", use: "old websites", perGpu: 220.6e9 },
  { name: "SHA-1", use: "old websites", perGpu: 70.2451e9 },
  { name: "SHA-256", use: "websites that don't use a password hash", perGpu: 28.3533e9 },
  { name: "md5crypt", use: "old Linux systems and routers", perGpu: 87.3678e6 },
  { name: "WPA2", use: "Wi-Fi passwords", perGpu: 3.4091e6 },
  { name: "sha512crypt", use: "Linux user accounts", perGpu: 1.4798e6 },
  { name: "PBKDF2-SHA256, 600,000 iterations", use: "password managers, websites", perGpu: (11.1572e6 * 1000) / 600_000 },
  { name: "bcrypt, cost 10", use: "websites", perGpu: (304.8e3 * 2 ** 5) / 2 ** 10 },
  { name: "scrypt, N = 16384", use: "websites, crypto wallets", perGpu: 7760 },
].map(({ name, use, perGpu }) => ({ name, use, guessesPerSecond: perGpu * RIG_GPUS }));

const TYPES = [
  { key: "lowercase", label: "lowercase letters", characters: "abcdefghijklmnopqrstuvwxyz" },
  { key: "uppercase", label: "uppercase letters", characters: "ABCDEFGHIJKLMNOPQRSTUVWXYZ" },
  { key: "digits", label: "digits", characters: "0123456789" },
  { key: "symbols", label: "symbols", characters: null }, // settings.symbolSet
];

/** The settings a first visit starts with. */
export function createDefaultSettings() {
  return {
    length: 20,
    lowercase: true,
    uppercase: true,
    digits: true,
    symbols: true,
    symbolSet: DEFAULT_SYMBOLS,
    avoidLookAlikes: false,
    requireEach: true,
    exclude: "",
  };
}

/** Settings read back from storage text; defaults for anything missing or broken. */
export function parseSettings(text) {
  let stored;
  try {
    stored = JSON.parse(text);
  } catch {
    stored = null;
  }
  return normalizeSettings(stored && typeof stored === "object" ? stored : {});
}

/** `settings` with every field present and valid; the length is clamped to MIN_LENGTH..MAX_LENGTH. */
export function normalizeSettings(settings) {
  const defaults = createDefaultSettings();
  const result = { ...defaults };
  for (const key of ["lowercase", "uppercase", "digits", "symbols", "avoidLookAlikes", "requireEach"]) {
    if (typeof settings[key] === "boolean") result[key] = settings[key];
  }
  for (const key of ["symbolSet", "exclude"]) {
    if (typeof settings[key] === "string") result[key] = settings[key];
  }
  // An empty number field gives "", which Number() would turn into 0: keep the default instead.
  const length = settings.length === "" || settings.length === null ? NaN : Number(settings.length);
  if (Number.isFinite(length)) result.length = Math.min(MAX_LENGTH, Math.max(MIN_LENGTH, Math.round(length)));
  return result;
}

/** The selected character types after exclusions, each a list of unique characters, with no
 * character in two groups. Types left empty are dropped. Returns [{ key, label, characters }]. */
export function getCharacterGroups(settings) {
  const excluded = new Set(Array.from(settings.exclude ?? ""));
  if (settings.avoidLookAlikes) for (const character of LOOK_ALIKES) excluded.add(character);
  const seen = new Set();
  const groups = [];
  for (const type of TYPES) {
    if (!settings[type.key]) continue;
    const characters = [];
    // Array.from splits by code point, so an emoji in the symbol set stays one character.
    for (const character of Array.from(type.characters ?? settings.symbolSet ?? "")) {
      if (/\s/u.test(character) || excluded.has(character) || seen.has(character)) continue;
      seen.add(character);
      characters.push(character);
    }
    if (characters.length > 0) groups.push({ key: type.key, label: type.label, characters });
  }
  return groups;
}

/** The settings in one line for the generator page, e.g. "20 characters: lowercase, uppercase,
 * digits and symbols, each at least once". */
export function describeSettings(settings) {
  const groups = getCharacterGroups(settings);
  if (groups.length === 0) return "No characters selected.";
  const labels = groups.map((group) => group.key);
  const types = labels.length === 1 ? labels[0] : `${labels.slice(0, -1).join(", ")} and ${labels.at(-1)}`;
  const rules = [];
  if (settings.requireEach && groups.length > 1) rules.push("each at least once");
  if (settings.avoidLookAlikes) rules.push("no look-alikes");
  // Count only what the exclusion removes: characters the password could otherwise contain.
  const available = new Set(getCharacterPool({ ...settings, exclude: "" }));
  const excluded = new Set(Array.from(settings.exclude ?? "").filter((character) => available.has(character))).size;
  if (excluded) rules.push(`${excluded} character${excluded === 1 ? "" : "s"} excluded`);
  return `${settings.length} characters: ${types}${rules.length ? `, ${rules.join(", ")}` : ""}.`;
}

/** All characters a password can contain, without duplicates. */
export function getCharacterPool(settings) {
  return getCharacterGroups(settings).flatMap((group) => group.characters);
}

/** A uniformly random integer in [0, n), from `random.getRandomValues`, without modulo bias. */
export function getRandomIndex(n, random = globalThis.crypto) {
  // The largest multiple of n that fits in 32 bits; values at or above it would favour small indexes.
  const limit = Math.floor(2 ** 32 / n) * n;
  const buffer = new Uint32Array(1);
  for (;;) {
    random.getRandomValues(buffer);
    if (buffer[0] < limit) return buffer[0] % n;
  }
}

/** Whether `characters` has at least one character of every group. */
export function hasEveryGroup(characters, groups) {
  return groups.every((group) => characters.some((character) => group.characters.includes(character)));
}

/** A new random password for `settings`, or "" when no characters are selected. */
export function generatePassword(settings, random = globalThis.crypto) {
  const groups = getCharacterGroups(settings);
  const pool = groups.flatMap((group) => group.characters);
  if (pool.length === 0) return "";
  for (;;) {
    const characters = Array.from({ length: settings.length }, () => pool[getRandomIndex(pool.length, random)]);
    if (!settings.requireEach || hasEveryGroup(characters, groups)) return characters.join("");
  }
}

/**
 * The entropy in bits of a password generated with `settings`: log2 of the number of passwords
 * the generator can produce, all equally likely. Without "each type" that is length · log2(pool).
 * With it, the share of passwords that contain every group follows from inclusion–exclusion over
 * the groups that are missing; it is computed as a fraction so long passwords don't overflow.
 */
export function calculateEntropy(settings) {
  const groups = getCharacterGroups(settings);
  const poolSize = groups.reduce((sum, group) => sum + group.characters.length, 0);
  if (poolSize === 0) return 0;
  const bits = settings.length * Math.log2(poolSize);
  if (!settings.requireEach || groups.length < 2) return bits;
  let validShare = 0;
  for (let mask = 0; mask < 1 << groups.length; mask++) {
    let missing = 0;
    let count = 0;
    groups.forEach((group, index) => {
      if (mask & (1 << index)) {
        missing += group.characters.length;
        count++;
      }
    });
    validShare += (count % 2 ? -1 : 1) * ((poolSize - missing) / poolSize) ** settings.length;
  }
  return validShare > 0 ? bits + Math.log2(validShare) : 0;
}

/** How strong `bits` of entropy are: { level (0–4), label, advice }. */
export function describeStrength(bits) {
  if (bits < 40) return { level: 0, label: "Very weak", advice: "Guessed in seconds to hours. Make it longer." };
  if (bits < 60) return { level: 1, label: "Weak", advice: "An offline attack can guess it. Make it longer." };
  if (bits < 75) return { level: 2, label: "Fair", advice: "Fine for a site that limits login attempts; longer is better." };
  if (bits < 100) return { level: 3, label: "Strong", advice: "Out of reach of today's attacks." };
  return { level: 4, label: "Very strong", advice: "Out of reach of any foreseeable attack." };
}

/** The average time to guess a password with `bits` of entropy: half the space at
 * GUESSES_PER_SECOND, as plain text ("3 hours", "4 million years"). */
export function estimateCrackTime(bits, guessesPerSecond = GUESSES_PER_SECOND) {
  const seconds = 2 ** Math.max(0, bits - 1) / guessesPerSecond;
  if (seconds < 1) return "less than a second";
  const units = [
    ["second", 60],
    ["minute", 60],
    ["hour", 24],
    ["day", 365.25],
    ["year", Infinity],
  ];
  let value = seconds;
  for (const [unit, size] of units) {
    if (value < size) {
      if (unit === "year") return formatYears(value);
      const rounded = Math.floor(value);
      return `${rounded} ${unit}${rounded === 1 ? "" : "s"}`;
    }
    value /= size;
  }
  return formatYears(value);
}

const AGE_OF_UNIVERSE_YEARS = 1.38e10;

const LARGE_NUMBER_NAMES = [
  [1e12, "trillion"],
  [1e9, "billion"],
  [1e6, "million"],
];

/** A guess rate in words with two or three significant digits ("2.7 trillion", "76,200"). */
export function formatGuessRate(guessesPerSecond) {
  for (const [scale, name] of LARGE_NUMBER_NAMES) {
    if (guessesPerSecond >= scale) {
      const value = guessesPerSecond / scale;
      return `${Number(value.toPrecision(value >= 100 ? 3 : 2)).toLocaleString("en-US")} ${name}`;
    }
  }
  return Number(guessesPerSecond.toPrecision(3)).toLocaleString("en-US");
}

const SUPERSCRIPT_DIGITS = "⁰¹²³⁴⁵⁶⁷⁸⁹";

/** The number of passwords that `bits` of entropy stand for, 2^bits, as plain text: exact up to a
 * million, then in scientific notation ("6.8 × 10³⁸"). */
export function formatPasswordCount(bits) {
  const count = 2 ** bits;
  if (count < 1e6) return Math.round(count).toLocaleString("en-US");
  const log10 = bits * Math.log10(2);
  let exponent = Math.floor(log10);
  let mantissa = Number((10 ** (log10 - exponent)).toFixed(1));
  if (mantissa >= 10) {
    mantissa = 1;
    exponent++;
  }
  const superscript = Array.from(String(exponent), (digit) => SUPERSCRIPT_DIGITS[digit]).join("");
  return `${mantissa} × 10${superscript}`;
}

function formatYears(years) {
  if (years >= 1000 * AGE_OF_UNIVERSE_YEARS) return "far longer than the age of the universe";
  if (years < 1e6) {
    const rounded = Math.floor(years);
    return `${rounded.toLocaleString("en-US")} year${rounded === 1 ? "" : "s"}`;
  }
  const scales = [
    [1e9, "billion"],
    [1e6, "million"],
  ];
  for (const [scale, name] of scales) {
    if (years >= scale && years < scale * 1000) return `${Math.floor(years / scale)} ${name} years`;
  }
  // 1e12 years and more: say it in multiples of the age of the universe.
  const times = Math.floor(years / AGE_OF_UNIVERSE_YEARS);
  return `${times.toLocaleString("en-US")} times the age of the universe`;
}

/** The kind of a character for colouring: "digit", "symbol" or "letter". */
export function getCharacterKind(character) {
  if (/\p{Nd}/u.test(character)) return "digit";
  if (/\p{L}/u.test(character)) return "letter";
  return "symbol";
}
