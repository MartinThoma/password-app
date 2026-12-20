# Product: Password Generator

## Users

Anyone who signs up for an account or changes a password and wants a strong, random password
quickly, on a phone or a computer, without trusting a website with it.

## Purpose

Make a strong random password in one tap, show how strong it is in terms a non-expert understands,
and push people towards keeping such passwords in a password manager.

## Requirements

- A password appears on start with reasonable defaults: 20 characters, lowercase, uppercase, digits
  and symbols, each type at least once (about 129 bits of entropy).
- The generator page stays short: the password, Copy and New password, the strength, a one-line
  summary of the settings with a "Change" link, and the password-manager advice as a one-line info
  box that shows the details only when clicked.
- Configurable on a separate settings page (`#settings`, opened by the sliders button next to "New password" or the "Change" link; Done,
  Escape and the browser's Back return), with a live preview of a password and its strength: length (4–128; slider up to 64, number field up to 128), each character type on or off,
  which symbols to use, avoid look-alike characters (`I l 1 | O 0 o`), use every selected type at
  least once, and any characters to never use. Every change makes a new password at once.
- Strength: the exact entropy in bits for the current settings, a label (Very weak to Very strong), a
  bar, and the average time to guess it at a stated attack speed (100 billion guesses per second).
- "Entropy" (on the generator and in the settings preview) opens an explanation: what the bits mean,
  how many passwords the current settings allow, and the average time to guess one offline on a
  stated high-end cracking rig for common hash types (fast hashes such as NTLM, MD5 and SHA-256;
  password hashes such as bcrypt, scrypt and PBKDF2 at stated cost settings).
- Copy to the clipboard in one tap; "New password" makes another with the same settings.
- A recommendation to keep passwords in a password manager, with plain reasons and examples.
- Randomness only from `crypto.getRandomValues`, without modulo bias.
- Privacy: passwords are never stored or sent; only the settings are saved (localStorage).
- Works offline after the first visit; installable on phones and desktops. The version and whether it
  is the latest are visible in the install dialog.

## Non-goals

- Passphrases from a word list, pronounceable passwords.
- Checking passwords the user typed, or checking against breach lists (would need a network).
- Storing or syncing passwords: that is the password manager's job.
