# Agent instructions

This app follows the **PWA standards 1.0.0**, which define every rule ID used here:
https://github.com/MartinThoma/pwa-standards/blob/main/skills/pwa-standards/STANDARDS.md
If the `pwa-standards` skill is installed, use it; it has the same rules plus the template.
Read the rules before changing the service worker, update, install, manifest, icons or the
Makefile. `make check` tells you which rule a change breaks.

## Files

- `PRODUCT.md`: the requirements. Read it before a feature change, and update it in the same commit.
- `DESIGN.md`: the design decisions (visual system, architecture). Update it in the same commit.
- `src/`: the app. `src/update.js`, `src/install.js` and `sw.js` are the generic PWA plumbing
  from the standards' template. Don't change them for one app; change the standard instead.
- `asset-manifest.js` is generated: run `make manifest`, never edit it.

## Every change

1. Make the change. A new top-level folder the browser loads goes into `ENTRIES` in
   `scripts/build-manifest.js` and into `PUBLIC_DIRS` in `scripts/serve.js`.
2. Run `make manifest`, then `make check` and `make test`. All three must pass before a commit.
3. For a release: raise `version` in `package.json` and `VERSION` in `src/version.js` (semver),
   run `make manifest`, and run `make test-browser` (needs `make install` once and Google Chrome).
4. Update `README.md`, `PRODUCT.md` and `DESIGN.md` if what they say changed.

## Rules that are easy to break

- Load nothing from another origin (no CDN, no web fonts, no analytics). Copy libraries into `vendor/`.
- Use only relative URLs (`src/app.js`, never `/src/app.js`).
- No inline `<script>` and no `on…=""` attributes: the CSP forbids them.
- If the app gets unsaved work, make `isBusy()` in `src/main.js` return true while it is open, so
  an update never reloads it away.
- Function names start with a verb (`renderList`, `getStatus`). Test names say which capability they
  check, and table-driven cases get an ID.

## Deviations

None. To deviate from a MUST rule, add a line `- Deviation <RULE-ID>: <reason>` here.
`make check` then reports that rule as "skip" instead of failing.
