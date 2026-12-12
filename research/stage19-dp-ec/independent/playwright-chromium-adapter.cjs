"use strict";
const { chromium } = require(process.env.SRL19_PLAYWRIGHT);
function select(options) {
  const { channel, ...requestedOptions } = options;
  return { ...requestedOptions, executablePath: process.env.SRL19_CHROMIUM };
}
module.exports = { chromium: {
  launch: options => chromium.launch(select(options)),
  launchPersistentContext: (profile, options) => chromium.launchPersistentContext(profile, select(options))
} };
