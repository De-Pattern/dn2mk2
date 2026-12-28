const { contextBridge, ipcRenderer, webUtils } = require("electron");
const calls = ["roots", "list", "mkdir", "rename", "trash", "move", "copy", "walk", "read", "write", "save", "keep", "kept", "forget", "config", "show", "working", "bar", "about", "quit"];
const pc = Object.fromEntries(calls.map(k => [k, async (...a) => { const r = await ipcRenderer.invoke(k, ...a); if (r && r.error) throw new Error(r.error); return r && r.ok; }]));
pc.pathOf = f => webUtils.getPathForFile(f); pc.onClosing = f => ipcRenderer.on("closing", () => f());
contextBridge.exposeInMainWorld("pc", pc);
