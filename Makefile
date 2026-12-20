# Password Generator. The app itself needs no build step; these targets are for development.
# The target names are the same in every app (PWA standards CMD-01).
#
#   make run           start the dev server, reachable from the local network; prints the URLs
#   make test          unit tests (node --test)
#   make test-browser  end-to-end test in headless Chrome (updates docs/screenshot*.png)
#   make check         check the app against the PWA standards, and the syntax of all JS
#   make manifest      rewrite asset-manifest.js (the files the service worker caches)
#   make icons         render icons/*.svg into the PNG icons
#   make install       install the dev dependency (Playwright, for the browser test and icons)
#
# Overrides: make run PORT=8080   make run HOST=127.0.0.1   (this computer only)

PORT ?= 8000
HOST ?= 0.0.0.0

.PHONY: help run test test-browser check manifest icons install

help:
	@sed -n 's/^#   //p' $(MAKEFILE_LIST)

run:
	@HOST=$(HOST) PORT=$(PORT) node scripts/serve.js

test:
	node --test "tests/*.test.js"

test-browser: node_modules
	node scripts/browser-test.js

check:
	@for f in sw.js src/*.js scripts/*.js scripts/*.mjs tests/*.js; do node --check "$$f" || exit 1; done
	node scripts/check-pwa.mjs .

manifest:
	node scripts/build-manifest.js

icons: node_modules
	node scripts/icons.js

install node_modules: package.json
	npm install
	@touch node_modules
