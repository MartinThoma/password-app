// "Install" button and version dialog (PWA standards INS-01 … INS-04). Generic: copy unchanged.
//
// Chromium browsers (Chrome, Edge, Android) fire `beforeinstallprompt`; the dialog then offers
// their own install prompt. Safari and Firefox have no such prompt, so the dialog shows the steps
// for the browser at hand. The dialog also shows which version runs here, whether it is the latest
// (update.js) and whether offline use is ready. Installed, the button stays: its label is then the
// version, green with a check mark when it is the latest, red with an update icon when there is a
// newer one.
//
// Markup it expects: see the #install button and #install-dialog in index.html.

import { APP_NAME } from "./version.js";
import { describeVersion } from "./update.js";

/** Which install steps fit this browser: "ios", "mac-safari", "firefox-android", "firefox", "chromium". */
export function detectPlatform(userAgent = navigator.userAgent, touchPoints = navigator.maxTouchPoints ?? 0) {
  const ios = /iPad|iPhone|iPod/.test(userAgent) || (/Macintosh/.test(userAgent) && touchPoints > 1);
  if (ios) return "ios";
  if (/Firefox\//.test(userAgent)) return /Android/.test(userAgent) ? "firefox-android" : "firefox";
  if (/Macintosh/.test(userAgent) && /Safari\//.test(userAgent) && !/Chrome\/|Chromium\/|Edg\//.test(userAgent)) {
    return "mac-safari";
  }
  return "chromium";
}

/** The install steps for a platform of detectPlatform(), as HTML. */
export function getInstallSteps(platform, appName = APP_NAME) {
  const steps = {
    ios: 'Tap the <b>Share</b> button <span aria-hidden="true">(□↑)</span>, then <b>Add to Home Screen</b>.',
    "mac-safari": "In the menu bar, choose <b>File → Add to Dock</b>.",
    "firefox-android": 'Open the menu <span aria-hidden="true">(⋮)</span> and choose <b>Add to Home screen</b>.',
    firefox:
      `Firefox on the desktop can't install web apps on most systems. ${appName} still works offline in ` +
      "this browser after the first visit; just open this address. To install it, open it in Chrome, Edge or Safari.",
    chromium:
      `Use the install icon at the right end of the address bar, or the browser menu → <b>Install ${appName}</b> ` +
      "(on Android: <b>Add to Home screen</b>). If it is already installed, open it from your apps.",
  };
  return steps[platform];
}

const STATUS_TEXT = {
  checking: "Looking for the latest version…",
  updating: `Downloading the new version… ${APP_NAME} reloads when it is ready.`,
  latest: "You have the latest version.",
  unknown: "Can't reach the server to look for a newer version (offline?).",
};

/**
 * What the button shows: { label, icon, state, title }. `state` picks the style: "latest" (green)
 * and "outdated" (red) for the installed app, "update" (the dot) when a newer version exists but
 * the app is not installed, "plain" otherwise. `result`, `current` and `updating` are those of
 * updates.getStatus().
 */
export function getButtonAppearance({ installed, result, current, updating }) {
  const outdated = result === "outdated";
  if (!installed) {
    return {
      label: updating ? "Updating…" : outdated ? "Update" : "Install",
      icon: "i-install",
      state: outdated ? "update" : "plain",
      title: outdated ? `A newer version of ${APP_NAME} is available` : `Install ${APP_NAME}; version`,
    };
  }
  const version = describeVersion(current);
  const [icon, state, note] = outdated
    ? ["i-update", "outdated", "a newer version is available"]
    : result === "latest"
      ? ["i-check", "latest", "this is the latest version"]
      : // Not known (yet): neither green nor red.
        ["i-install", "plain", result === "checking" ? "looking for a newer version" : "can't look for a newer version"];
  return { label: updating ? "Updating…" : `v${current.app}`, icon, state, title: `${APP_NAME} ${version}: ${note}` };
}

/**
 * `updates` is the object of startUpdates() (update.js). The button opens a dialog with the
 * version that runs here, the latest one and "Update now", and with the way to install.
 */
export function startInstallButton({ button, dialog, toast, updates }) {
  const standalone = matchMedia("(display-mode: standalone)");
  let deferredPrompt = null;
  let wasInstalled = false;
  const isInstalled = () => wasInstalled || standalone.matches || navigator.standalone === true;
  const label = button.querySelector(".label");
  const icon = button.querySelector("use");
  const installNow = dialog.querySelector("[data-install-now]");

  function refreshButton() {
    const appearance = getButtonAppearance({ ...updates.getStatus(), installed: isInstalled() });
    label.textContent = appearance.label;
    icon.setAttribute("href", `#${appearance.icon}`);
    button.dataset.state = appearance.state;
    button.title = appearance.title;
    dialog.querySelector("[data-install-section]").hidden = isInstalled();
    installNow.hidden = deferredPrompt === null;
  }

  function showVersion(status = updates.getStatus()) {
    refreshButton();
    dialog.querySelector("[data-version-current]").textContent = describeVersion(status.current);
    const line = dialog.querySelector("[data-version-status]");
    line.dataset.state = status.updating ? "checking" : status.result;
    line.querySelector("span").textContent = status.updating
      ? STATUS_TEXT.updating
      : status.result === "outdated"
        ? status.latest
          ? `A newer version is available: ${describeVersion(status.latest)}.`
          : "A newer version is ready."
        : STATUS_TEXT[status.result];
    const updateNow = dialog.querySelector("[data-update-now]");
    updateNow.hidden = status.result !== "outdated";
    updateNow.disabled = Boolean(status.updating);
    updateNow.textContent = status.updating ? "Updating…" : "Update now";
    dialog.querySelector("[data-check-again]").disabled = Boolean(status.updating);
  }

  addEventListener("beforeinstallprompt", (event) => {
    event.preventDefault(); // show our button instead of the browser's mini-infobar
    deferredPrompt = event;
    refreshButton();
  });
  addEventListener("appinstalled", () => {
    deferredPrompt = null;
    wasInstalled = true;
    refreshButton();
    dialog.close?.();
    toast(`${APP_NAME} is installed. Open it from your apps; it works without internet.`);
  });
  standalone.addEventListener("change", refreshButton);

  installNow.addEventListener("click", async () => {
    if (!deferredPrompt) return;
    const prompt = deferredPrompt;
    deferredPrompt = null; // a prompt can only be shown once
    refreshButton();
    prompt.prompt();
    const { outcome } = await prompt.userChoice;
    if (outcome !== "accepted") toast(`Not installed. You can install ${APP_NAME} later with the same button.`);
  });
  dialog.querySelector("[data-update-now]").addEventListener("click", () => updates.apply());
  dialog.querySelector("[data-check-again]").addEventListener("click", () => {
    showVersion({ ...updates.getStatus(), result: "checking" });
    updates.check().then(showVersion);
  });

  button.addEventListener("click", async () => {
    showVersion();
    updates.check().then(showVersion);
    await openDialog(dialog);
  });

  refreshButton();
  return {
    /** Call when the answer of updates.getStatus() changed. */
    refresh() {
      if (dialog.open) showVersion();
      else refreshButton();
    },
  };
}

async function openDialog(dialog) {
  const steps = dialog.querySelector("[data-install-steps]");
  const status = dialog.querySelector("[data-offline-status]");
  steps.innerHTML = getInstallSteps(detectPlatform());
  if (!window.isSecureContext || !("serviceWorker" in navigator)) {
    steps.innerHTML =
      `Installing and offline use need a secure connection. Open ${APP_NAME} through an ` +
      "<b>https://</b> address, or on this computer through <b>localhost</b>.";
    setStatus(status, "unavailable", "Offline use is not available on this connection.");
    dialog.showModal();
    return;
  }
  setStatus(status, "pending", "Preparing offline use…");
  dialog.showModal();
  await navigator.serviceWorker.ready;
  setStatus(status, "ready", "Ready for offline use on this device.");
}

function setStatus(element, state, text) {
  element.dataset.state = state;
  element.querySelector("span").textContent = text;
}
