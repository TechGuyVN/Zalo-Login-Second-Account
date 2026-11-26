const { contextBridge, ipcRenderer, webFrame } = require('electron');

// Cầu nối hẹp: trang chỉ có thể gửi nội dung thông báo và nhận sự kiện click.
let clickHandler = null;
contextBridge.exposeInMainWorld('__zaloBridge', {
  notify: (data) => ipcRenderer.send('zalo:notify', data),
  onClick: (cb) => { clickHandler = cb; },
});
ipcRenderer.on('zalo:notify-click', (_e, id) => {
  try { clickHandler && clickHandler(id); } catch {}
});

// Chạy trong "main world" của trang, trước mọi script của Zalo.
function mainWorld() {
  // 1) Che dấu vết Electron: userAgentData giống Google Chrome
  try {
    const uad = navigator.userAgentData;
    if (uad) {
      const major = (navigator.userAgent.match(/Chrome\/(\d+)/) || [])[1] || '';
      const brands = [
        { brand: 'Google Chrome', version: major },
        { brand: 'Chromium', version: major },
        { brand: 'Not_A Brand', version: '24' },
      ];
      const orig = uad.getHighEntropyValues.bind(uad);
      const fake = {
        brands, mobile: false, platform: 'Windows',
        getHighEntropyValues: async (hints) => {
          const v = await orig(hints);
          v.brands = brands;
          if (v.fullVersionList) {
            v.fullVersionList = brands.map((b) => ({ brand: b.brand, version: b.brand === 'Not_A Brand' ? '24.0.0.0' : `${major}.0.0.0` }));
          }
          return v;
        },
        toJSON: () => ({ brands, mobile: false, platform: 'Windows' }),
      };
      Object.defineProperty(Navigator.prototype, 'userAgentData', { get: () => fake, configurable: true });
    }
  } catch {}

  // 2) Thay Notification của trang bằng bản chuyển sang toast Windows
  const bridge = window.__zaloBridge;
  if (!bridge) return;
  const live = new Map();
  let seq = 0;
  bridge.onClick((id) => {
    const n = live.get(id);
    if (!n) return;
    window.focus();
    try {
      const ev = new Event('click');
      n.dispatchEvent(ev);
      if (typeof n.onclick === 'function') n.onclick.call(n, ev);
    } catch {}
  });

  class ZNotification extends EventTarget {
    constructor(title, opts = {}) {
      super();
      this.title = String(title ?? '');
      this.body = String(opts.body ?? '');
      this.icon = opts.icon ? String(opts.icon) : '';
      this.tag = opts.tag ? String(opts.tag) : '';
      this.data = opts.data;
      this.onclick = null; this.onshow = null; this.onclose = null; this.onerror = null;
      this.id = `n${++seq}`;
      live.set(this.id, this);
      if (live.size > 100) live.delete(live.keys().next().value);
      let icon = this.icon;
      try { if (icon) icon = new URL(icon, location.href).href; } catch {}
      bridge.notify({ id: this.id, title: this.title, body: this.body, icon, tag: this.tag });
      setTimeout(() => {
        const ev = new Event('show');
        this.dispatchEvent(ev);
        if (typeof this.onshow === 'function') this.onshow(ev);
      }, 0);
    }
    close() {
      live.delete(this.id);
      const ev = new Event('close');
      this.dispatchEvent(ev);
      if (typeof this.onclose === 'function') this.onclose(ev);
    }
    static get permission() { return 'granted'; }
    static requestPermission(cb) {
      if (typeof cb === 'function') cb('granted');
      return Promise.resolve('granted');
    }
    static get maxActions() { return 0; }
  }
  Object.defineProperty(window, 'Notification', { value: ZNotification, writable: true, configurable: true });

  // Một số trang dùng ServiceWorkerRegistration.showNotification
  try {
    const proto = window.ServiceWorkerRegistration && ServiceWorkerRegistration.prototype;
    if (proto) {
      proto.showNotification = function (title, opts) {
        new ZNotification(title, opts);
        return Promise.resolve();
      };
    }
  } catch {}
}

const code = `(${mainWorld.toString()})();`;
if (typeof contextBridge.executeInMainWorld === 'function') {
  contextBridge.executeInMainWorld({ func: mainWorld });
} else {
  webFrame.executeJavaScript(code);
}
