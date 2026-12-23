const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('ql', {
  read: name => ipcRenderer.invoke('store:read', name),
  write: (name, data) => ipcRenderer.invoke('store:write', name, data),
  open: kind => ipcRenderer.invoke('dialog:open', kind),
  save: payload => ipcRenderer.invoke('dialog:save', payload),
  connect: cfg => ipcRenderer.invoke('remote:connect', cfg),
  run: (id, sql, opts) => ipcRenderer.invoke('remote:run', id, sql, opts),
  schema: id => ipcRenderer.invoke('remote:schema', id),
  close: id => ipcRenderer.invoke('remote:close', id),
  external: url => ipcRenderer.invoke('open:external', url),
});
