"use strict";

// The fixed Windows test bodies stay byte-identical. Only the browser launcher
// is adapted to an explicitly provided Linux Chromium binary.
const playwright = require(process.env.SRL19_REAL_PLAYWRIGHT || "playwright");
const executablePath = process.env.SRL19_CHROMIUM_EXECUTABLE;
if (!executablePath) throw Error("SRL19_CHROMIUM_EXECUTABLE is required");

function linuxOptions(windowsOptions) {
  const { channel, args = [], ...rest } = windowsOptions;
  if (channel !== "msedge") throw Error("Unexpected fixed test browser channel");
  const linuxArgs = args.filter(arg => !arg.startsWith("--disable-features=msImplicitSignin"));
  return { ...rest, executablePath, args: linuxArgs };
}

module.exports = {
  chromium: {
    launch: (options) => playwright.chromium.launch(linuxOptions(options)),
    launchPersistentContext: (profile, options) =>
      playwright.chromium.launchPersistentContext(profile, linuxOptions(options)),
  },
};
