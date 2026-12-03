// For the app's own pages (report.html). Provides chrome.storage.local and a working print button.
(function () {
  var B = window.AndroidPanel;
  function load() { try { return JSON.parse(B.storageGet() || '{}'); } catch (e) { return {}; } }
  function pick(keys) {
    var s = load(), o = {};
    if (keys == null) return s;
    if (typeof keys === 'string') keys = [keys];
    if (Array.isArray(keys)) keys.forEach(function (k) { if (k in s) o[k] = s[k]; });
    else Object.keys(keys).forEach(function (k) { o[k] = (k in s) ? s[k] : keys[k]; });
    return o;
  }
  window.chrome = {
    runtime: { getURL: function (p) { return p; } },
    storage: { local: {
      get: function (keys, cb) { var r = pick(keys); if (cb) { cb(r); return; } return Promise.resolve(r); },
      set: function (obj, cb) { B.storageSet(JSON.stringify(obj)); if (cb) cb(); return Promise.resolve(); }
    } }
  };
  window.print = function () { B.print(); };
})();
