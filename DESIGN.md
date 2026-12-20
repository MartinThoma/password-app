# Design: Password Generator

## Architecture

Follows the PWA standards 1.0.0 without deviations. App logic in `src/model.js` (no DOM, unit
tested), UI wiring in `src/main.js`. Settings are stored in `localStorage` on every change; the
generated password is kept only in memory. `isBusy()` is always false, so updates are applied as
soon as they are downloaded (a reload then simply shows a fresh password).

## Generation and entropy

- A random index is drawn from a 32-bit `crypto.getRandomValues` value, rejecting values at or
  above the largest multiple of the pool size, so every character is equally likely.
- The pool is the union of the selected types after exclusions, without duplicates and whitespace.
  A character that is in an earlier type (a letter typed into the symbols field) counts there only.
- "Use every selected type at least once" regenerates the whole password until it qualifies. Inserting
  one character per type and shuffling would make some passwords likelier than others. With
  rejection all qualifying passwords are equally likely, so the entropy is exactly
  `log2(qualifying passwords)`, computed by inclusion–exclusion over the types as
  `L·log2(N) + log2(Σ_S (−1)^k ((N − m)/N)^L)`, summed over every subset S of the types, where
  k is the number of types in S and m their number of characters. This stays finite for long passwords.
- Default symbols are ASCII punctuation without double and single quotes, backslash and backtick, which some sites and command lines
  handle badly; the user can edit the set.
- Strength levels: < 40 bits very weak, < 60 weak, < 75 fair, < 100 strong, otherwise very strong.
  The time to guess assumes an offline attack at 10¹¹ guesses per second and half the space on
  average; the page states that assumption.
- The entropy dialog shows the bits with one decimal (the page floors them), so they agree with the
  number of passwords next to them. Its crack-time table (`HASH_SPEEDS` in `src/model.js`) uses
  single-card hashcat v6.2.6 benchmarks of an RTX 5090 (February 2025,
  https://gist.github.com/Chick3nman/09bac0775e6393468c2925c1e1363d5c) times 8 cards. The benchmark
  runs slow hashes at a low cost, so their speed is scaled linearly to the cost the row names:
  bcrypt from cost 5 to cost 10 (÷ 32), PBKDF2-SHA256 from 1000 (hashcat prints 999) to 600,000 iterations (the OWASP
  recommendation). scrypt (N = 16384), sha512crypt (5000 rounds), md5crypt and WPA2 are at their
  usual settings already. Argon2 has no benchmark there, so it has no row; the text names it among
  the slow hashes. The times use the same `estimateCrackTime` as the page, so they agree with it.

## Visual design

- Tokens in `src/styles.css` (`--bg`, `--surface`, `--text`, `--muted`, `--line`, `--accent`,
  `--ok`, `--bad`, `--warn`, `--fair`, `--digit`, `--symbol`), each with a light and a dark value.
- Two views in one page, switched by the URL hash: the generator (password and strength,
  password-manager advice) and the settings (`#settings`). The hash makes the browser's Back button
  and a bookmark work without a second HTML file, so the PWA keeps one page and one cached shell.
  Done goes back in history when the settings were opened in the page, and otherwise drops the
  hash, so Back from the generator never lands on the settings again. Escape does the same as
  Done, except while a dialog is open (Escape then closes the dialog). Switching views moves focus
  to the new view's heading.
- "entropy" is a `<button class="term">` that looks like a word with a dotted accent underline,
  inside running text, and opens a modal `<dialog>` (wider than the install dialog, for the table).
  The table is filled from the current settings each time it opens; settings cannot change while it
  is open. On a phone the hash's usage wraps under its name and the table fits without scrolling. When
  every hash takes the same time (the defaults: longer than the age of the universe for all), the
  time is said once above the table and the time column is left out, instead of ten identical cells.
- The password-manager advice is a `<details>` info box (accent-tinted, no shadow, so it reads as a
  note rather than a feature): one line with an icon and chevron, the reasons and examples on click.
  Native `<details>` gives keyboard and screen-reader support without script.
- The settings view has a sticky preview card (password and strength), so the effect of every
  change is visible while scrolling through the options.
- Cards on a warm neutral background, one column up to 40 rem wide.
- The password is monospace, wraps anywhere (no sideways scrolling for 128 characters), and colours
  digits blue and symbols magenta so similar characters are easier to tell apart.
- The strength bar fills at 128 bits; its colour goes red → orange → yellow → green with the level.
- Buttons are pills of at least 44 px; checkboxes are 22 px inside 44 px rows.

## Motion

Buttons shrink slightly while pressed, the strength bar animates its width, toasts fade in. All
motion is off with `prefers-reduced-motion`.
