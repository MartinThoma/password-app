# Password Generator

Generate strong random passwords, offline and on your own device. Choose the length and which
characters to use, and see how strong the result is: its entropy in bits and how long an attacker
would need to guess it. Passwords are never stored or sent anywhere. Password Generator can be
installed as an app on phones and desktops.

![Password Generator showing a 24-character password with 152 bits of entropy](docs/screenshot.png)

## Features

- **Strong defaults**: 20 characters from lowercase, uppercase, digits and symbols, each at least once
  (about 129 bits).
- **Configurable** on a separate settings page (the sliders button next to "New password"): length 4–128,
  each character type on or off, your own set of symbols, avoid look-alikes (`I l 1 | O 0 o`), and
  characters to never use. A live preview shows the effect; settings are remembered.

  ![The settings page with a live preview of the password](docs/screenshot-settings.png)
- **Strength at a glance**: exact entropy in bits, a rating from "Very weak" to "Very strong", and the
  average time to guess the password at 100 billion guesses per second. A tap on "entropy" explains
  it and shows how long a rig of 8 RTX 5090 cards would need for the current settings, for common
  hash types from NTLM and MD5 to bcrypt and scrypt.
- **Secure randomness**: `crypto.getRandomValues` with rejection sampling, so every character is
  equally likely.
- **Copy** in one tap, and a reminder to keep the password in a password manager (an info box
  that opens for the details).
- **Install** as an app (button in the top bar): opens in its own window and works without
  internet. Chrome, Edge and Android show their install prompt; on Safari and Firefox the button
  explains the steps.
- **Version and updates**: the same button shows which version runs and whether it is the latest.
  New versions are fetched on start, when the window comes back to the front, and hourly.
- Light and dark mode, phone to desktop.

## Development

No build step: the files in this repository are the app. Node.js 22 or later is needed for the
development tools only.

| command             | does                                                               |
|---------------------|--------------------------------------------------------------------|
| `make run`          | serve the app at http://localhost:8000/ and on the local network   |
| `make test`         | unit tests                                                         |
| `make install`      | install Playwright (once), for the browser test and the icons      |
| `make test-browser` | end-to-end test in headless Chrome; updates the screenshots        |
| `make check`        | check the app against the PWA standards                            |
| `make manifest`     | rewrite `asset-manifest.js` after changing files                   |
| `make icons`        | render `icons/*.svg` into the PNG icons                            |

On another device in the network the app works over `http://`, but installing and offline use
need `https://` or `localhost`.

## Deploy

Copy the repository (without `node_modules/`) to any static web server with HTTPS, or enable GitHub
Pages for the default branch. No server configuration is needed: installed copies pick up a new
version even when a CDN still caches the old files.

## License

MIT
