"use strict";
/* Zebra Sticker 100x50 — portable desktop shell.
   The whole web app (app/index.html) runs inside this window, offline.
   When launched as the portable .exe, saved designs, layout and settings
   are stored in a ZebraStickerData folder next to the .exe, so they
   travel on the USB drive with the app. */
const { app, BrowserWindow, Menu, dialog, shell } = require("electron");
const path = require("path");
const fs = require("fs");

const APP_NAME = "Zebra Sticker 100×50";
const VERSION = "0.3.0";
const DEVELOPER = "Boris Bjeljac";
const EMAIL = "borisbjeljac5@gmail.com";

/* Portable data next to the .exe (electron-builder portable sets
   PORTABLE_EXECUTABLE_DIR). Fall back to the normal user-data folder
   when that folder is not writable. */
(function portableUserData() {
  const dir = process.env.PORTABLE_EXECUTABLE_DIR;
  if (!dir) return;
  const dataDir = path.join(dir, "ZebraStickerData");
  try {
    fs.mkdirSync(dataDir, { recursive: true });
    fs.accessSync(dataDir, fs.constants.W_OK);
    app.setPath("userData", dataDir);
  } catch (e) { /* keep default userData */ }
})();

let win = null;

function aboutDialog() {
  dialog.showMessageBox(win, {
    type: "info",
    title: "About " + APP_NAME,
    message: APP_NAME + " — version " + VERSION,
    detail:
      "Portable sticker designer for 100 × 50 mm labels on a Zebra ZD220.\n\n" +
      "Developer: " + DEVELOPER + "\n" +
      "Contact: " + EMAIL + "\n\n" +
      "For inquiries or questions about this software, contact the developer by email.",
    buttons: ["Email the developer", "Close"],
    defaultId: 1,
    cancelId: 1
  }).then(result => {
    if (result.response === 0) {
      shell.openExternal("mailto:" + EMAIL + "?subject=Zebra%20Sticker%20100x50");
    }
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1500,
    height: 940,
    minWidth: 900,
    minHeight: 620,
    title: APP_NAME,
    icon: path.join(__dirname, "build", "icon.png"),
    autoHideMenuBar: false,
    webPreferences: {
      preload: path.join(__dirname, "preload.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });

  const menu = Menu.buildFromTemplate([
    {
      label: "File",
      submenu: [
        { label: "Print sticker", accelerator: "CmdOrCtrl+P",
          click: () => win.webContents.executeJavaScript(
            "document.getElementById('print-btn').click()") },
        { label: "Export PDF (100 × 50 mm)", accelerator: "CmdOrCtrl+E",
          click: () => win.webContents.executeJavaScript(
            "document.getElementById('pdf-btn').click()") },
        { type: "separator" },
        { role: "quit" }
      ]
    },
    {
      label: "Edit",
      submenu: [
        { role: "undo" }, { role: "redo" }, { type: "separator" },
        { role: "cut" }, { role: "copy" }, { role: "paste" },
        { role: "selectAll" }
      ]
    },
    {
      label: "View",
      submenu: [
        { role: "reload" }, { role: "togglefullscreen" },
        { type: "separator" },
        { role: "resetZoom" }, { role: "zoomIn" }, { role: "zoomOut" }
      ]
    },
    {
      label: "Help",
      submenu: [
        { label: "About " + APP_NAME, click: aboutDialog },
        { label: "Email the developer",
          click: () => shell.openExternal(
            "mailto:" + EMAIL + "?subject=Zebra%20Sticker%20100x50") },
        { label: "Project on GitHub",
          click: () => shell.openExternal(
            "https://github.com/borisbjeljac5/zebra-sticker-100x50") }
      ]
    }
  ]);
  Menu.setApplicationMenu(menu);

  /* Downloads (PDF / PNG / ZPL / design files) get a proper save dialog
     instead of silently landing in a temp folder. */
  win.webContents.session.on("will-download", (event, item) => {
    const target = dialog.showSaveDialogSync(win, {
      title: "Save file",
      defaultPath: item.getFilename()
    });
    if (target) item.setSavePath(target);
    else item.cancel();
  });

  /* External links (email, GitHub) open in the system browser/mail app. */
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^(https?:|mailto:)/.test(url)) shell.openExternal(url);
    return { action: "deny" };
  });
  win.webContents.on("will-navigate", (event, url) => {
    if (!url.startsWith("file://")) {
      event.preventDefault();
      if (/^(https?:|mailto:)/.test(url)) shell.openExternal(url);
    }
  });

  win.loadFile(path.join(__dirname, "app", "index.html"));
  win.on("closed", () => { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on("second-instance", () => {
    if (win) { if (win.isMinimized()) win.restore(); win.focus(); }
  });
  app.whenReady().then(createWindow);
  app.on("window-all-closed", () => app.quit());
  app.on("activate", () => { if (!win) createWindow(); });
}
