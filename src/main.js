// Entry point: wires the generator UI to its model, and the generic install and update modules.
// Only the settings are saved (localStorage); a generated password lives in this page only.

import { startInstallButton } from "./install.js";
import {
  GUESSES_PER_SECOND,
  HASH_SPEEDS,
  RIG_GPUS,
  calculateEntropy,
  createDefaultSettings,
  describeSettings,
  describeStrength,
  estimateCrackTime,
  formatGuessRate,
  formatPasswordCount,
  generatePassword,
  getCharacterKind,
  getCharacterPool,
  normalizeSettings,
  parseSettings,
} from "./model.js";
import { showToast } from "./toast.js";
import { describeVersion, startUpdates } from "./update.js";

const STORAGE_KEY = "password-generator";
const $ = (id) => document.getElementById(id);

/** Checkbox id in the page → settings key. */
const CHECKBOXES = {
  lowercase: "lowercase",
  uppercase: "uppercase",
  digits: "digits",
  symbols: "symbols",
  "require-each": "requireEach",
  "avoid-look-alikes": "avoidLookAlikes",
};

let settings = parseSettings(localStorage.getItem(STORAGE_KEY));
let password = "";

function renderSettings() {
  $("length-range").value = String(Math.min(settings.length, Number($("length-range").max)));
  $("length-number").value = String(settings.length);
  for (const [id, key] of Object.entries(CHECKBOXES)) $(id).checked = settings[key];
  $("symbol-set").value = settings.symbolSet;
  $("symbol-set").disabled = !settings.symbols;
  $("exclude").value = settings.exclude;
}

/** Shows the password one span per character, so digits and symbols can be told apart by colour;
 * on the generator page and as the preview on the settings page. */
function renderPassword() {
  for (const output of [$("password"), $("preview-password")]) {
    output.replaceChildren(
      ...Array.from(password, (character) => {
        const span = document.createElement("span");
        span.className = getCharacterKind(character);
        span.textContent = character;
        return span;
      }),
    );
  }
  $("empty-note").hidden = password !== "";
  $("copy").disabled = password === "";
  $("regenerate").disabled = password === "";
}

function renderStrength() {
  const poolSize = getCharacterPool(settings).length;
  const bits = calculateEntropy(settings);
  const strength = describeStrength(bits);
  $("strength").dataset.level = String(strength.level);
  $("strength-label").textContent = poolSize ? strength.label : "No password";
  $("preview-label").textContent = poolSize ? strength.label : "No password";
  $("preview-bits").textContent = String(Math.floor(bits));
  $("settings-summary").textContent = describeSettings(settings);
  $("entropy-bits").textContent = String(Math.floor(bits));
  // Full at 128 bits: beyond that nothing changes in practice.
  $("meter-fill").style.width = `${Math.min(100, (bits / 128) * 100)}%`;
  const rate = `${GUESSES_PER_SECOND / 1e9} billion guesses per second`;
  $("strength-detail").textContent = poolSize
    ? `${settings.length} characters from a set of ${poolSize}. At ${rate}, guessing it would take ` +
      `${estimateCrackTime(bits)} on average. ${strength.advice}`
    : "";
}

/** Fills the entropy explanation for the current settings: the number of possible passwords, and
 * the time to guess one for each hash in HASH_SPEEDS. When every hash takes the same time (with the
 * defaults: "far longer than the age of the universe"), it is said once instead of in every row. */
function renderEntropyDialog() {
  const bits = calculateEntropy(settings);
  $("entropy-count").textContent = getCharacterPool(settings).length
    ? `Your settings: ${bits.toFixed(1)} bits, about ${formatPasswordCount(bits)} possible passwords.`
    : "Your settings: no character type selected, so there is no password to guess.";
  $("rig-description").textContent = `a rig of ${RIG_GPUS} RTX 5090 graphics cards`;
  const times = HASH_SPEEDS.map(({ guessesPerSecond }) => estimateCrackTime(bits, guessesPerSecond));
  const sameTime = new Set(times).size === 1;
  $("crack-same-time").hidden = !sameTime;
  $("crack-same-time").textContent = sameTime ? `Average time for every hash below: ${times[0]}.` : "";
  $("crack-time-heading").hidden = sameTime;
  $("crack-rows").replaceChildren(
    ...HASH_SPEEDS.map(({ name, use, guessesPerSecond }, index) => {
      const row = document.createElement("tr");
      const hash = document.createElement("th");
      hash.scope = "row";
      const usage = document.createElement("small");
      usage.textContent = use;
      hash.append(name, usage);
      const rate = document.createElement("td");
      rate.textContent = formatGuessRate(guessesPerSecond);
      row.append(hash, rate);
      if (!sameTime) {
        const time = document.createElement("td");
        time.textContent = times[index];
        row.append(time);
      }
      return row;
    }),
  );
}

function openEntropyDialog() {
  renderEntropyDialog();
  $("entropy-dialog").showModal();
}
for (const button of document.querySelectorAll("[data-explain-entropy]")) {
  button.addEventListener("click", openEntropyDialog);
}

function regenerate() {
  password = generatePassword(settings);
  renderPassword();
  renderStrength();
}

/** Applies a settings change, saves it, and makes a new password that follows it. */
function changeSettings(change) {
  // A cleared length field keeps the current length (normalizeSettings ignores "").
  if (change.length === "") change = { ...change, length: settings.length };
  settings = normalizeSettings({ ...settings, ...change });
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
  renderSettings();
  regenerate();
}

$("length-range").addEventListener("input", (event) => changeSettings({ length: event.target.value }));
// The number field commits on change (blur or Enter), so typing "12" does not briefly make a 4.
$("length-number").addEventListener("change", (event) => changeSettings({ length: event.target.value }));
for (const [id, key] of Object.entries(CHECKBOXES)) {
  $(id).addEventListener("change", (event) => changeSettings({ [key]: event.target.checked }));
}
$("symbol-set").addEventListener("input", (event) => changeSettings({ symbolSet: event.target.value }));
$("exclude").addEventListener("input", (event) => changeSettings({ exclude: event.target.value }));
$("reset").addEventListener("click", () => changeSettings(createDefaultSettings()));
$("regenerate").addEventListener("click", regenerate);

// ---------- Views: the generator, and the settings at #settings ----------

/** Whether the settings view was opened inside this page, so Done can go back in history. */
let openedInPage = false;

/** Shows the view the URL hash asks for; `focus` moves focus to its heading (after a navigation). */
function renderView({ focus = false } = {}) {
  const showSettings = location.hash === "#settings";
  $("generator-view").hidden = showSettings;
  $("settings-view").hidden = !showSettings;
  document.title = showSettings ? "Settings – Password Generator" : "Password Generator";
  if (focus) {
    scrollTo(0, 0);
    $(showSettings ? "settings-heading" : "password-heading").focus({ preventScroll: true });
  }
}

addEventListener("hashchange", () => {
  openedInPage = location.hash === "#settings" || openedInPage;
  renderView({ focus: true });
});
/** Returns from the settings to the generator. */
function closeSettings() {
  // Going back keeps the history clean (Back from the generator then leaves the app). A page that
  // was opened at #settings directly has nothing to go back to, so it drops the hash instead.
  if (openedInPage) {
    history.back();
  } else {
    history.replaceState(null, "", location.pathname + location.search);
    renderView({ focus: true });
  }
}

$("close-settings").addEventListener("click", (event) => {
  event.preventDefault();
  closeSettings();
});
// Escape leaves the settings, unless it is closing a dialog (the install dialog handles its own).
addEventListener("keydown", (event) => {
  if (event.key !== "Escape" || event.defaultPrevented || $("settings-view").hidden) return;
  if (document.querySelector("dialog[open]")) return;
  event.preventDefault();
  closeSettings();
});

/** Copies with the Clipboard API; on plain http:// (no secure context) it selects the password instead. */
async function copyPassword() {
  try {
    await navigator.clipboard.writeText(password);
    showToast("Copied. Save it in your password manager.", { duration: 3000 });
  } catch {
    const range = document.createRange();
    range.selectNodeContents($("password"));
    getSelection().removeAllRanges();
    getSelection().addRange(range);
    showToast("Couldn't copy here. The password is selected: copy it with Ctrl+C or your device's menu.");
  }
}
$("copy").addEventListener("click", copyPassword);

let install = null;
const updates = startUpdates({
  // Settings are saved as they change and a password is one click away, so an update may reload
  // at any time.
  isBusy: () => false,
  confirmLoss: () => true,
  onChange: (status) => {
    install?.refresh();
    $("version").textContent = `Version ${describeVersion(status.current)}`;
  },
  toast: showToast,
});
install = startInstallButton({ button: $("install"), dialog: $("install-dialog"), toast: showToast, updates });

renderSettings();
renderView();
regenerate();
// For the browser test and debugging; not used by the app itself.
window.app = { getSettings: () => settings, getPassword: () => password };
