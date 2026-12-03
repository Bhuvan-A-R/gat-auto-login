// Gives content.js the small part of the Chrome extension API it uses (chrome.storage.local, chrome.runtime).
// It is declared as a local variable, so the website never sees a window.chrome object.
var chrome = (function () {
  var store = __STORE__;
  var listeners = [];
  function pick(keys) {
    var o = {};
    if (keys == null) { for (var k in store) o[k] = store[k]; return o; }
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) keys.forEach(function (k) { if (k in store) o[k] = store[k]; });
    else Object.keys(keys).forEach(function (k) { o[k] = (k in store) ? store[k] : keys[k]; });
    return o;
  }
  return {
    runtime: {
      id: 'gat-auto-login-android',
      getURL: function (p) { return p; },
      getManifest: function () { return { version: '__VER__' }; },
      onMessage: { addListener: function (f) { listeners.push(f); } },
      sendMessage: function (m) {
        if (m && m.type === 'openReport' && window.AndroidPage) window.AndroidPage.openReport();
        return Promise.resolve();
      }
    },
    storage: { local: {
      get: function (keys, cb) { var r = pick(keys); if (cb) { cb(r); return; } return Promise.resolve(r); },
      set: function (obj, cb) {
        for (var k in obj) store[k] = obj[k];
        try { if (window.AndroidPage) window.AndroidPage.saveStore(JSON.stringify(obj)); } catch (e) { }
        if (cb) cb();
        return Promise.resolve();
      }
    } }
  };
})();
