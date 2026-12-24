'use strict'

const { existsSync } = require('node:fs')

// CI runs the suite in the runner's preinstalled Chrome. Elsewhere, the Playwright Chromium at
// /opt/pw-browsers/chromium (cloud dev containers often have one) is used when it is there, and
// CHROME_BIN names any other Chrome or Chromium.
const LOCAL_CHROMIUM = '/opt/pw-browsers/chromium'
const chrome =
  process.env.CHROME_BIN || (!process.env.CI && existsSync(LOCAL_CHROMIUM) ? LOCAL_CHROMIUM : null)

// Chrome's sandbox can't start inside a container, or as root.
const noSandbox = process.env.CI || process.getuid?.() === 0

if (typeof module !== 'undefined') {
  module.exports = {
    test_page: 'tests/index.html?hidepassed',
    cwd: 'dist',
    disable_watching: true,
    launch_in_ci: ['Chrome'],
    launch_in_dev: ['Chrome'],
    browser_start_timeout: 120,
    // An axe audit can block the page for seconds on a slow or shared machine. Testem's defaults
    // drop a browser that misses a 5s heartbeat and fail the run if it isn't back within 10s.
    // This sets both to 30s.
    browser_disconnect_timeout: 30,
    ...(chrome && { browser_paths: { Chrome: chrome } }),
    browser_args: {
      Chrome: {
        ci: [
          noSandbox ? '--no-sandbox' : null,
          '--headless',
          '--disable-dev-shm-usage',
          '--disable-software-rasterizer',
          '--mute-audio',
          '--remote-debugging-port=0',
          '--window-size=1440,900',
          // The light scheme, as on the CI runners. A Mac in dark mode otherwise runs another path.
          '--blink-settings=preferredColorScheme=1',
        ].filter(Boolean),
      },
    },
  }
}
