'use strict';

const { nativeTheme } = require('electron');

// Must match --bg in theme.css, so the window never flashes the wrong colour while its page loads.
function windowBackground() {
  return nativeTheme.shouldUseDarkColors ? '#231c15' : '#f3ebe0';
}

module.exports = { windowBackground };
