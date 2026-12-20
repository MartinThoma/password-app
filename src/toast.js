// Short messages at the bottom of the screen, optionally with one action button.
// showToast() returns the element, so a caller can remove a message that is no longer true.

let region = null;

function getRegion() {
  if (!region) {
    region = document.createElement("div");
    region.className = "toasts";
    region.setAttribute("role", "status");
    region.setAttribute("aria-live", "polite");
    document.body.append(region);
  }
  return region;
}

/** Shows `text` for `duration` ms. `action` is { label, run }; `error` styles it as a problem. */
export function showToast(text, { duration = 5000, action, error = false } = {}) {
  const toast = document.createElement("div");
  toast.className = error ? "toast error" : "toast";
  const message = document.createElement("span");
  message.textContent = text;
  toast.append(message);
  if (action) {
    const button = document.createElement("button");
    button.type = "button";
    button.className = "button small";
    button.textContent = action.label;
    button.addEventListener("click", () => {
      toast.remove();
      action.run();
    });
    toast.append(button);
  }
  getRegion().append(toast);
  setTimeout(() => toast.remove(), duration);
  return toast;
}
