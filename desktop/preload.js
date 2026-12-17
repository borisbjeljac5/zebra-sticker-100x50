"use strict";
/* Minimal bridge: the web app needs nothing from Node. This only marks
   that it is running inside the portable desktop shell. */
const { contextBridge } = require("electron");
contextBridge.exposeInMainWorld("zebraStickerDesktop", {
  version: "0.2.1",
  portable: !!process.env.PORTABLE_EXECUTABLE_DIR
});
