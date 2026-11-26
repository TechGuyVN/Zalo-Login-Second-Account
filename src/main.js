const {
  app, BrowserWindow, Tray, Menu, Notification, nativeImage, session, shell, ipcMain, net,
} = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { execFile } = require('child_process');

const ZALO_URL = 'https://chat.zalo.me/';
const APP_ID = 'Zalo.Desktop';
const PARTITION = 'persist:zalo'; // giữ cookie/localStorage => không phải login lại

// ---- Giả lập Chrome thật: bỏ "Electron/x.y" và tên app khỏi User-Agent ----
const chromeVer = process.versions.chrome; // trùng engine thật để tránh lệch feature
const chromeMajor = chromeVer.split('.')[0];
const USER_AGENT =
  `Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) ` +
  `Chrome/${chromeMajor}.0.0.0 Safari/537.36`;
const SEC_CH_UA =
  `"Google Chrome";v="${chromeMajor}", "Chromium";v="${chromeMajor}", "Not_A Brand";v="24"`;
app.userAgentFallback = USER_AGENT;

// Một số máy (GPU kép / nhiều màn hình) bị cửa sổ trắng khi dùng tăng tốc phần cứng.
// Mặc định tắt GPU; đặt biến môi trường ZALO_GPU=1 để bật lại.
if (process.env.ZALO_GPU !== '1') {
  app.disableHardwareAcceleration();
}

let win = null;
let tray = null;
let quitting = false;
let lastUnread = 0;
let lastWebNotifyAt = 0;
const notifications = new Map(); // giữ tham chiếu để không bị GC (click sẽ mất)

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', showWindow);
}

app.setAppUserModelId(APP_ID); // bắt buộc để Windows hiển thị toast

function makeIcon(unread) {
  // Vẽ icon tròn xanh (đỏ khi có tin chưa đọc) bằng bitmap BGRA, không cần file ảnh.
  const size = 32;
  const buf = Buffer.alloc(size * size * 4);
  const [r, g, b] = unread > 0 ? [229, 57, 53] : [0, 104, 255];
  const c = (size - 1) / 2;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const d = Math.hypot(x - c, y - c);
      const a = Math.max(0, Math.min(1, size / 2 - d)) * 255;
      const i = (y * size + x) * 4;
      buf[i] = b; buf[i + 1] = g; buf[i + 2] = r; buf[i + 3] = a;
    }
  }
  return nativeImage.createFromBitmap(buf, { width: size, height: size });
}

const LOGO = nativeImage.createFromPath(path.join(__dirname, '..', 'assets', 'zalo.png'));
function trayIcon(unread) {
  return unread > 0 || LOGO.isEmpty() ? makeIcon(unread) : LOGO.resize({ width: 32, height: 32 });
}

function showWindow() {
  if (!win) return;
  if (win.isMinimized()) win.restore();
  win.show();
  win.focus();
}

function setupSession() {
  const ses = session.fromPartition(PARTITION);
  ses.setUserAgent(USER_AGENT, 'vi-VN,vi;q=0.9,en-US;q=0.8,en;q=0.7');

  // Client hints giống Chrome (Electron mặc định chỉ khai báo "Chromium")
  ses.webRequest.onBeforeSendHeaders((details, cb) => {
    const h = details.requestHeaders;
    for (const k of Object.keys(h)) {
      const lk = k.toLowerCase();
      if (lk === 'sec-ch-ua') h[k] = SEC_CH_UA;
      if (lk === 'user-agent') h[k] = USER_AGENT;
    }
    cb({ requestHeaders: h });
  });

  // Cho phép thông báo, mic/camera (gọi điện), clipboard
  const allowed = new Set([
    'notifications', 'media', 'clipboard-read', 'clipboard-sanitized-write',
    'fullscreen', 'mediaKeySystem', 'persistent-storage',
  ]);
  ses.setPermissionRequestHandler((_wc, perm, cb) => cb(allowed.has(perm)));
  ses.setPermissionCheckHandler((_wc, perm) => allowed.has(perm));
  return ses;
}

// ---------------- Thông báo Windows ----------------
// Thư mục chứa ảnh cho toast (Windows chỉ đọc ảnh từ file local, không đọc từ asar/http)
const MEDIA_DIR = () => path.join(app.getPath('userData'), 'toast-media');
let LOGO_FILE = null;

function prepareToastMedia() {
  try {
    fs.mkdirSync(path.join(MEDIA_DIR(), 'avatars'), { recursive: true });
    LOGO_FILE = path.join(MEDIA_DIR(), 'zalo-logo.png');
    fs.writeFileSync(LOGO_FILE, LOGO.resize({ width: 192, height: 192 }).toPNG());
  } catch { LOGO_FILE = null; }
}

// Đăng ký tên hiển thị "Zalo" + logo cho AppUserModelID, nếu không Windows sẽ
// hiện mã "local.zalo.webdesktop" ở đầu thông báo (do app portable không được cài).
function registerToastIdentity() {
  if (process.platform !== 'win32') return;

  // Cách chuẩn của Windows: shortcut Start Menu mang AppUserModelID => toast hiện tên + logo.
  // Bản cài đặt (NSIS) đã tự tạo shortcut này; chỉ bản portable/dev mới cần tự tạo.
  const installed = app.isPackaged && !process.env.PORTABLE_EXECUTABLE_FILE;
  if (!installed) try {
    const exe = process.env.PORTABLE_EXECUTABLE_FILE || process.execPath;
    const isDev = !app.isPackaged;
    const lnk = path.join(app.getPath('appData'), 'Microsoft', 'Windows', 'Start Menu', 'Programs', 'Zalo.lnk');
    shell.writeShortcutLink(lnk, fs.existsSync(lnk) ? 'replace' : 'create', {
      target: exe,
      args: isDev ? `"${app.getAppPath()}"` : '',
      cwd: path.dirname(exe),
      description: 'Zalo',
      icon: isDev ? path.join(__dirname, '..', 'assets', 'zalo.ico') : exe,
      iconIndex: 0,
      appUserModelId: APP_ID,
    });
  } catch (e) { console.error('shortcut failed:', e); }

  const key = `HKCU\\Software\\Classes\\AppUserModelId\\${APP_ID}`;
  const set = (name, value) =>
    execFile('reg', ['add', key, '/v', name, '/t', 'REG_SZ', '/d', value, '/f'], { windowsHide: true }, () => {});
  set('DisplayName', 'Zalo');
  if (LOGO_FILE) set('IconUri', LOGO_FILE);
  set('IconBackgroundColor', 'FFFFFFFF');
}

const xmlEscape = (s) => String(s).replace(/[<>&"']/g, (c) =>
  ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', '"': '&quot;', "'": '&apos;' }[c]));
const fileUri = (p) => 'file:///' + p.replace(/\\/g, '/').split('/').map(encodeURIComponent).join('/').replace(/^([A-Za-z])%3A/, '$1:');

// Tải avatar người gửi (qua session Zalo để có cookie), lưu PNG, cache theo URL
function fetchAvatar(url) {
  return new Promise((resolve) => {
    if (!url || !/^https?:/.test(url)) return resolve(null);
    const file = path.join(MEDIA_DIR(), 'avatars',
      crypto.createHash('sha1').update(url).digest('hex') + '.png');
    if (fs.existsSync(file)) return resolve(file);
    let done = false;
    const finish = (v) => { if (!done) { done = true; resolve(v); } };
    setTimeout(() => finish(null), 3000);
    try {
      const req = net.request({ url, partition: PARTITION });
      const chunks = [];
      req.on('response', (res) => {
        res.on('data', (c) => chunks.push(c));
        res.on('end', () => {
          const img = nativeImage.createFromBuffer(Buffer.concat(chunks));
          if (img.isEmpty()) return finish(null);
          try { fs.writeFileSync(file, img.resize({ width: 128, height: 128 }).toPNG()); finish(file); }
          catch { finish(null); }
        });
        res.on('error', () => finish(null));
      });
      req.on('error', () => finish(null));
      req.end();
    } catch { finish(null); }
  });
}

function buildToastXml({ title, body, image }) {
  const img = image ? `<image placement="appLogoOverride" hint-crop="circle" src="${xmlEscape(fileUri(image))}"/>` : '';
  const bodyXml = body ? `<text hint-maxLines="3">${xmlEscape(body)}</text>` : '';
  return `<toast activationType="foreground" launch="zalo-open">
  <visual>
    <binding template="ToastGeneric">
      <text hint-maxLines="1">${xmlEscape(title)}</text>
      ${bodyXml}
      ${img}
    </binding>
  </visual>
  <audio src="ms-winsoundevent:Notification.IM"/>
</toast>`;
}

async function nativeNotify({ title, body, iconUrl, onClick }) {
  if (!Notification.isSupported()) return;
  title = (title || 'Zalo').trim();
  body = (body || '').trim();
  const avatar = (await fetchAvatar(iconUrl)) || LOGO_FILE;

  const opts = { title, body, silent: false };
  if (process.platform === 'win32') opts.toastXml = buildToastXml({ title, body, image: avatar });
  else if (avatar) opts.icon = avatar;

  const n = new Notification(opts);
  const key = Symbol('n');
  notifications.set(key, n);
  n.on('click', () => { showWindow(); onClick && onClick(); });
  n.on('close', () => notifications.delete(key));
  n.on('failed', (_e, err) => {
    // XML lỗi => dùng toast mặc định để không mất thông báo
    notifications.delete(key);
    const f = new Notification({ title, body, icon: avatar || undefined });
    f.on('click', () => { showWindow(); onClick && onClick(); });
    f.show();
    console.error('toast failed:', err);
  });
  n.show();
  setTimeout(() => notifications.delete(key), 5 * 60 * 1000);
}

function updateUnread(count) {
  if (!win) return;
  if (count > lastUnread && !win.isFocused()) {
    win.flashFrame(true);
    // Fallback: nếu trang không tự bắn Notification thì app tự báo
    if (Date.now() - lastWebNotifyAt > 4000) {
      nativeNotify({ title: 'Tin nhắn mới', body: `Bạn có ${count} tin nhắn chưa đọc` });
    }
  }
  if (count !== lastUnread) {
    lastUnread = count;
    tray?.setImage(trayIcon(count));
    tray?.setToolTip(count ? `Zalo – ${count} tin chưa đọc` : 'Zalo');
    win.setOverlayIcon(count ? makeIcon(1).resize({ width: 16, height: 16 }) : null,
      count ? `${count} tin chưa đọc` : '');
  }
}

function parseUnread(title) {
  const m = /^\((\d+)\+?\)/.exec(title || '');
  return m ? parseInt(m[1], 10) : 0;
}

function createWindow() {
  setupSession();
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 800,
    minHeight: 600,
    title: 'Zalo',
    icon: path.join(__dirname, '..', 'assets', 'zalo.ico'),
    autoHideMenuBar: true,
    backgroundColor: '#ffffff',
    show: true,
    webPreferences: {
      partition: PARTITION,
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false, // để socket nhận tin vẫn chạy khi ẩn xuống tray
      spellcheck: false,
    },
  });

  win.loadURL(ZALO_URL);

  // F12: DevTools, Ctrl+R / F5: tải lại
  win.webContents.on('before-input-event', (e, input) => {
    if (input.type !== 'keyDown') return;
    if (input.key === 'F12') { win.webContents.toggleDevTools(); e.preventDefault(); }
    if (input.key === 'F5' || (input.control && input.key.toLowerCase() === 'r')) {
      win.webContents.reload(); e.preventDefault();
    }
  });
  // Renderer bị crash => tự tải lại thay vì để trắng
  win.webContents.on('render-process-gone', () => setTimeout(() => win?.webContents.reload(), 1000));

  win.on('page-title-updated', (e, title) => {
    updateUnread(parseUnread(title));
  });
  win.on('focus', () => win.flashFrame(false));

  // Đóng cửa sổ = thu xuống tray, vẫn nhận thông báo
  win.on('close', (e) => {
    if (!quitting) { e.preventDefault(); win.hide(); flushStorage(); }
  });

  // Link ngoài mở bằng trình duyệt mặc định
  const isZalo = (u) => {
    try { return /(^|\.)zalo\.me$|(^|\.)zaloapp\.com$|(^|\.)zadn\.vn$/.test(new URL(u).hostname); }
    catch { return false; }
  };
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (isZalo(url) && !/\/(download|dl)\b/.test(url)) return { action: 'allow' };
    shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!isZalo(url)) { e.preventDefault(); shell.openExternal(url); }
  });
}

function testNotify() {
  nativeNotify({
    title: 'Zalo',
    body: 'Thông báo đang hoạt động. Bạn sẽ nhận được tin nhắn mới tại đây.',
  });
}

function createTray() {
  tray = new Tray(trayIcon(0));
  tray.setToolTip('Zalo');
  tray.setContextMenu(Menu.buildFromTemplate([
    { label: 'Mở Zalo', click: showWindow },
    { label: 'Tải lại', click: () => win?.webContents.reload() },
    { label: 'Thử thông báo', click: testNotify },
    {
      label: 'Khởi động cùng Windows',
      type: 'checkbox',
      checked: app.getLoginItemSettings().openAtLogin,
      click: (item) => app.setLoginItemSettings({ openAtLogin: item.checked }),
    },
    { type: 'separator' },
    { label: 'Thoát', click: () => { quitting = true; app.quit(); } },
  ]));
  tray.on('click', showWindow);
}

// Notification do trang Zalo tạo ra (preload chuyển sang đây)
ipcMain.on('zalo:notify', (e, data) => {
  if (!win || e.sender !== win.webContents) return;
  lastWebNotifyAt = Date.now();
  if (win.isFocused() && win.isVisible()) return; // đang xem thì khỏi báo
  win.flashFrame(true);
  nativeNotify({
    title: String(data?.title || 'Zalo').slice(0, 200),
    body: String(data?.body || '').slice(0, 500),
    iconUrl: typeof data?.icon === 'string' ? data.icon : undefined,
    onClick: () => win.webContents.send('zalo:notify-click', data?.id),
  });
});

app.whenReady().then(() => {
  prepareToastMedia();
  registerToastIdentity();
  createWindow();
  createTray();
  if (process.env.ZALO_TEST_NOTIFY === '1') setTimeout(testNotify, 3000);
});

// Ghi cookie + storage xuống đĩa ngay (mặc định Chromium ~30s mới ghi)
async function flushStorage() {
  const ses = session.fromPartition(PARTITION);
  try { await ses.cookies.flushStore(); } catch {}
  try { ses.flushStorageData(); } catch {}
}
setInterval(flushStorage, 10 * 1000);

let flushed = false;
app.on('before-quit', (e) => {
  quitting = true;
  if (flushed) return;
  e.preventDefault();
  flushStorage().finally(() => { flushed = true; app.quit(); });
});
app.on('window-all-closed', (e) => e.preventDefault?.());
