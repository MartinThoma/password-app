// Tests of the password generator's logic (src/model.js).
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  DEFAULT_SYMBOLS,
  HASH_SPEEDS,
  LOOK_ALIKES,
  MAX_LENGTH,
  MIN_LENGTH,
  calculateEntropy,
  createDefaultSettings,
  describeSettings,
  describeStrength,
  estimateCrackTime,
  formatGuessRate,
  formatPasswordCount,
  generatePassword,
  getCharacterGroups,
  getCharacterKind,
  getCharacterPool,
  getRandomIndex,
  parseSettings,
} from "../src/model.js";

/** Settings: the defaults with `change` applied. */
function createSettings(change = {}) {
  return { ...createDefaultSettings(), ...change };
}

/** A fake random source that returns `values` in order, then repeats the last one. */
function createFakeRandom(values) {
  let index = 0;
  return {
    getRandomValues(buffer) {
      buffer[0] = values[Math.min(index++, values.length - 1)];
      return buffer;
    },
  };
}

/** The exact entropy, counting every password of `length` over the groups' sizes by brute force. */
function countEntropyByBruteForce(groupSizes, length, requireEach) {
  const poolSize = groupSizes.reduce((a, b) => a + b, 0);
  const groupOf = groupSizes.flatMap((size, group) => Array(size).fill(group));
  let valid = 0;
  const total = poolSize ** length;
  for (let n = 0; n < total; n++) {
    const seen = new Set();
    for (let rest = n, i = 0; i < length; i++, rest = Math.floor(rest / poolSize)) seen.add(groupOf[rest % poolSize]);
    if (!requireEach || seen.size === groupSizes.length) valid++;
  }
  return Math.log2(valid);
}

test("the defaults make a 20-character password with every character type", () => {
  const settings = createDefaultSettings();
  const password = generatePassword(settings);
  assert.equal(password.length, 20);
  assert.match(password, /[a-z]/);
  assert.match(password, /[A-Z]/);
  assert.match(password, /[0-9]/);
  assert.ok(Array.from(password).some((character) => DEFAULT_SYMBOLS.includes(character)), password);
});

for (const [id, change, allowed] of [
  ["lowercase-only", { uppercase: false, digits: false, symbols: false }, /^[a-z]+$/],
  ["digits-only", { lowercase: false, uppercase: false, symbols: false }, /^[0-9]+$/],
  ["letters-without-look-alikes", { digits: false, symbols: false, avoidLookAlikes: true }, /^[a-np-zA-HJ-NP-Z]+$/],
  ["custom-symbols-only", { lowercase: false, uppercase: false, digits: false, symbolSet: "!?" }, /^[!?]+$/],
  ["digits-with-exclusions", { lowercase: false, uppercase: false, symbols: false, exclude: "13579" }, /^[02468]+$/],
]) {
  test(`a password uses only the selected characters: ${id}`, () => {
    const settings = createSettings({ length: 64, ...change });
    for (let i = 0; i < 50; i++) assert.match(generatePassword(settings), allowed);
  });
}

test("every selected type appears at least once when that rule is on, even in the shortest password", () => {
  const settings = createSettings({ length: MIN_LENGTH });
  for (let i = 0; i < 200; i++) {
    const password = generatePassword(settings);
    for (const group of getCharacterGroups(settings)) {
      assert.ok(Array.from(password).some((character) => group.characters.includes(character)), `${password} lacks ${group.key}`);
    }
  }
});

test("a password is empty when no characters are selected", () => {
  const settings = createSettings({ lowercase: false, uppercase: false, digits: false, symbols: false });
  assert.equal(generatePassword(settings), "");
  assert.equal(calculateEntropy(settings), 0);
});

test("excluding every character of a type drops that type from the rules", () => {
  const settings = createSettings({ lowercase: false, uppercase: false, symbols: false, exclude: "0123456789" });
  assert.deepEqual(getCharacterGroups(settings), []);
  assert.equal(generatePassword(settings), "");
});

test("the character pool has no duplicates, whitespace or look-alikes", () => {
  const settings = createSettings({ symbolSet: "!! aA1#\t", avoidLookAlikes: true });
  const pool = getCharacterPool(settings);
  assert.equal(new Set(pool).size, pool.length);
  assert.ok(!pool.includes(" ") && !pool.includes("\t"));
  for (const character of LOOK_ALIKES) assert.ok(!pool.includes(character), character);
  assert.deepEqual(getCharacterGroups(settings).at(-1).characters, ["!", "#"]);
});

test("a random index is uniform: draws that would cause modulo bias are rejected", () => {
  // For n = 3 the limit is 4294967295 (the largest multiple of 3 below 2^32); that value is drawn
  // again instead of becoming index 0.
  const random = createFakeRandom([4294967295, 4294967295, 7]);
  assert.equal(getRandomIndex(3, random), 1);
});

test("a random index stays within range for any pool size", () => {
  for (const n of [1, 2, 3, 10, 94, 1000]) {
    for (let i = 0; i < 100; i++) {
      const index = getRandomIndex(n);
      assert.ok(Number.isInteger(index) && index >= 0 && index < n, `${index} for n = ${n}`);
    }
  }
});

for (const [id, change, bits] of [
  ["lowercase-length-10", { length: 10, uppercase: false, digits: false, symbols: false }, 10 * Math.log2(26)],
  ["digits-length-4", { length: 4, lowercase: false, uppercase: false, symbols: false }, Math.log2(10_000)],
  ["all-types-without-rule", { length: 20, requireEach: false }, 20 * Math.log2(26 + 26 + 10 + DEFAULT_SYMBOLS.length)],
]) {
  test(`the entropy is length × log2(pool size) without the each-type rule: ${id}`, () => {
    assert.ok(Math.abs(calculateEntropy(createSettings(change)) - bits) < 1e-9, calculateEntropy(createSettings(change)));
  });
}

for (const [id, symbolSet, digits, length] of [
  ["two-types-length-4", "!#", false, 4],
  ["three-types-length-5", "!#", true, 5],
  ["three-types-length-3", "!", true, 3],
]) {
  test(`the entropy counts exactly the passwords that contain every type: ${id}`, () => {
    // Small pools, so brute force can count every password; lowercase and uppercase cut down by exclusion.
    const exclude = "cdefghijklmnopqrstuvwxyzCDEFGHIJKLMNOPQRSTUVWXYZ23456789";
    const settings = createSettings({ length, uppercase: false, digits, symbolSet, exclude });
    const sizes = getCharacterGroups(settings).map((group) => group.characters.length);
    const expected = countEntropyByBruteForce(sizes, length, true);
    assert.ok(Math.abs(calculateEntropy(settings) - expected) < 1e-9, `${calculateEntropy(settings)} vs ${expected}`);
  });
}

test("the entropy stays finite for the longest password", () => {
  const bits = calculateEntropy(createSettings({ length: MAX_LENGTH }));
  assert.ok(Number.isFinite(bits) && bits > 800, String(bits));
});

for (const [id, bits, label] of [
  ["very-weak", 20, "Very weak"],
  ["weak", 50, "Weak"],
  ["fair", 70, "Fair"],
  ["strong", 90, "Strong"],
  ["very-strong", 130, "Very strong"],
]) {
  test(`a strength label matches the entropy: ${id}`, () => {
    assert.equal(describeStrength(bits).label, label);
  });
}

for (const [id, bits, text] of [
  ["instant", 10, "less than a second"],
  ["seconds", 38, "1 second"],
  ["hours", 50, "1 hour"],
  ["years", 70, "187 years"],
  ["millions-of-years", 90, "196 million years"],
  ["billions-of-years", 100, "200 billion years"],
  ["age-of-universe-multiples", 105, "465 times the age of the universe"],
  ["beyond-universe", 200, "far longer than the age of the universe"],
]) {
  test(`a time to crack is said in plain words: ${id}`, () => {
    assert.equal(estimateCrackTime(bits), text);
  });
}

for (const [id, rate, text] of [
  ["trillions", 2.7208e12, "2.7 trillion"],
  ["hundreds-of-billions", 562e9, "562 billion"],
  ["millions", 11.8384e6, "12 million"],
  ["below-a-million", 76_200, "76,200"],
  ["rounded-below-a-million", 148_633.4, "149,000"],
]) {
  test(`a guess rate is said in words: ${id}`, () => {
    assert.equal(formatGuessRate(rate), text);
  });
}

for (const [id, bits, text] of [
  ["one-password", 0, "1"],
  ["exact-below-a-million", 10, "1,024"],
  ["scientific", 129, "6.8 × 10³⁸"],
  ["mantissa-rounds-up", Math.log2(9.99e20), "1 × 10²¹"],
]) {
  test(`the number of possible passwords is written out: ${id}`, () => {
    assert.equal(formatPasswordCount(bits), text);
  });
}

test("the hash table lists hashes from fastest to slowest", () => {
  const rates = HASH_SPEEDS.map((hash) => hash.guessesPerSecond);
  assert.deepEqual(rates, [...rates].sort((a, b) => b - a));
  assert.ok(rates.every((rate) => rate > 0));
});

for (const [id, name, rate] of [
  ["fast-hash", "MD5", 8 * 220.6e9],
  ["bcrypt-scaled-to-cost-10", "bcrypt, cost 10", (8 * 304.8e3) / 32],
  ["pbkdf2-scaled-to-600k", "PBKDF2-SHA256, 600,000 iterations", (8 * 11.1572e6 * 1000) / 600_000],
]) {
  test(`a hash's guess rate is for the cost setting it names: ${id}`, () => {
    const hash = HASH_SPEEDS.find((entry) => entry.name === name);
    assert.ok(Math.abs(hash.guessesPerSecond / rate - 1) < 1e-12, `${hash.guessesPerSecond} vs ${rate}`);
  });
}

for (const [id, text, expected] of [
  ["nothing-saved", null, createDefaultSettings()],
  ["broken-json", "{length", createDefaultSettings()],
  ["not-an-object", "42", createDefaultSettings()],
  ["saved", '{"length":32,"symbols":false,"exclude":"x"}', createSettings({ length: 32, symbols: false, exclude: "x" })],
  ["too-short", '{"length":1}', createSettings({ length: MIN_LENGTH })],
  ["too-long", '{"length":5000}', createSettings({ length: MAX_LENGTH })],
  ["empty-length", '{"length":""}', createDefaultSettings()],
  ["null-length", '{"length":null}', createDefaultSettings()],
  ["wrong-types", '{"length":"abc","digits":"yes","symbolSet":7}', createDefaultSettings()],
]) {
  test(`settings are read back from storage: ${id}`, () => {
    assert.deepEqual(parseSettings(text), expected);
  });
}

for (const [id, character, kind] of [
  ["letter", "a", "letter"],
  ["digit", "7", "digit"],
  ["symbol", "#", "symbol"],
]) {
  test(`a character is classified for colouring: ${id}`, () => {
    assert.equal(getCharacterKind(character), kind);
  });
}

for (const [id, change, text] of [
  ["defaults", {}, "20 characters: lowercase, uppercase, digits and symbols, each at least once."],
  ["one-type", { uppercase: false, digits: false, symbols: false }, "20 characters: lowercase."],
  [
    "two-types-with-rules",
    { length: 12, uppercase: false, symbols: false, avoidLookAlikes: true, exclude: "ab b" },
    "12 characters: lowercase and digits, each at least once, no look-alikes, 2 characters excluded.",
  ],
  ["nothing-selected", { lowercase: false, uppercase: false, digits: false, symbols: false }, "No characters selected."],
  [
    "exclusions-outside-the-pool-not-counted",
    { exclude: "\"'`é" },
    "20 characters: lowercase, uppercase, digits and symbols, each at least once.",
  ],
  [
    "look-alikes-not-counted-twice",
    { uppercase: false, symbols: false, avoidLookAlikes: true, exclude: "0lx" },
    "20 characters: lowercase and digits, each at least once, no look-alikes, 1 character excluded.",
  ],
]) {
  test(`the settings are summed up in one line: ${id}`, () => {
    assert.equal(describeSettings(createSettings(change)), text);
  });
}
