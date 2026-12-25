const { app, BrowserWindow, dialog, protocol, session } = require("electron");
const { createReadStream } = require("node:fs");
const { open, stat } = require("node:fs/promises");
const { Readable } = require("node:stream");
const path = require("node:path");

const origin = "wanjing://lookup";
const home = `${origin}/storybook.html`;
const webRoot = path.join(__dirname, "web");
const dataRoot = path.join(process.resourcesPath, "lookup-data");
const mimeTypes = {
  ".css": "text/css; charset=utf-8", ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".json": "application/json", ".ico": "image/x-icon", ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg", ".pdf": "application/pdf", ".png": "image/png",
  ".svg": "image/svg+xml", ".webp": "image/webp", ".woff2": "font/woff2"
};

protocol.registerSchemesAsPrivileged([{
  scheme: "wanjing", privileges: {
    standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true
  }
}]);

function resource(url) {
  if (url.protocol !== "wanjing:" || url.host !== "lookup" || url.username || url.password) return;
  const pathname = decodeURIComponent(url.pathname === "/" ? "/storybook.html" : url.pathname);
  const segments = pathname.slice(1).split("/");
  if (segments.some(segment => !segment || segment === "." || segment === ".." ||
      /[\\:\x00-\x1f]/.test(segment) || /[. ]$/.test(segment))) return;
  const extension = path.extname(pathname).toLowerCase();
  if (!Object.hasOwn(mimeTypes, extension)) return;
  if (pathname.startsWith("/media/wanjing/") || pathname.startsWith("/assets/wanjing/")) {
    return {
      filename: path.join(dataRoot, ...segments), type: mimeTypes[extension],
      mayBeWebp: [".png", ".jpg", ".jpeg"].includes(extension) &&
        (pathname.startsWith("/media/wanjing/") || pathname.startsWith("/assets/wanjing/cards/"))
    };
  }
  if ((segments.length === 1 && ["storybook.html", "pdf.html"].includes(segments[0])) ||
      (pathname.startsWith("/assets/") && [".js", ".mjs", ".css", ".woff2"].includes(extension))) {
    return { filename: path.join(webRoot, ...segments), type: mimeTypes[extension] };
  }
}

async function serve(request) {
  if (!["GET", "HEAD"].includes(request.method)) return new Response(null, { status: 405 });
  let file;
  try { file = resource(new URL(request.url)); } catch { return new Response(null, { status: 400 }); }
  if (!file) return new Response(null, { status: 404 });
  const info = await stat(file.filename).catch(() => undefined);
  if (!info?.isFile()) return new Response(null, { status: 404 });
  // Keep the old indexed filenames on disk so upgrading replaces the old files.
  if (file.mayBeWebp) {
    try {
      const handle = await open(file.filename, "r");
      try {
        const prefix = Buffer.alloc(12);
        const { bytesRead } = await handle.read(prefix, 0, prefix.length, 0);
        if (bytesRead === 12 && prefix.toString("ascii", 0, 4) === "RIFF" &&
            prefix.toString("ascii", 8, 12) === "WEBP") file.type = "image/webp";
      } finally {
        await handle.close();
      }
    } catch {
      return new Response(null, { status: 404 });
    }
  }
  const headers = {
    "Content-Type": file.type,
    "Content-Length": String(info.size),
    "Accept-Ranges": "bytes",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; connect-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; worker-src 'self' blob:; object-src 'none'; base-uri 'none'; form-action 'none'"
  };
  let range;
  const requested = request.headers.get("range");
  if (requested) {
    const match = /^bytes=(\d*)-(\d*)$/.exec(requested);
    const start = match?.[1] ? Number(match[1]) : Math.max(0, info.size - Number(match?.[2]));
    const end = match?.[1] && match[2] ? Math.min(info.size - 1, Number(match[2])) : info.size - 1;
    if (!match || !Number.isSafeInteger(start) || start < 0 || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${info.size}` } });
    }
    range = { start, end };
    headers["Content-Length"] = String(end - start + 1);
    headers["Content-Range"] = `bytes ${start}-${end}/${info.size}`;
  }
  const body = request.method === "HEAD" ? null : Readable.toWeb(createReadStream(file.filename, range));
  return new Response(body, { status: range ? 206 : 200, headers });
}

const offlineSession = "persist:wanjing-lookup";
let pdfWindow;

function navigate(win, url) {
  win.loadURL(url).catch(error => {
    // Loading a different book cancels the previous navigation.
    if (error.code === "ERR_ABORTED" || win.isDestroyed()) return;
    dialog.showErrorBox("万境奇旅查阅台", "无法打开本地查阅台。请确认程序文件夹内的文件都还在，不要单独移动 EXE。");
    win.close();
  });
}

function openPdf(url, parent) {
  if (!pdfWindow || pdfWindow.isDestroyed()) {
    const reader = openWindow(url, parent);
    pdfWindow = reader;
    reader.on("closed", () => {
      if (pdfWindow === reader) pdfWindow = undefined;
    });
    return;
  }
  navigate(pdfWindow, url);
  if (pdfWindow.isMinimized()) pdfWindow.restore();
  pdfWindow.focus();
}

function openWindow(url, parent) {
  const win = new BrowserWindow({
    width: parent ? 960 : 1440, height: parent ? 800 : 900, minWidth: 390, minHeight: 560,
    parent, autoHideMenuBar: true, backgroundColor: "#101c2a",
    title: "万境奇旅 · 查阅台",
    icon: path.join(dataRoot, "assets", "wanjing", "wanjing-shortcut.ico"),
    webPreferences: {
      partition: offlineSession, sandbox: true, contextIsolation: true, nodeIntegration: false
    }
  });
  win.removeMenu();
  win.webContents.on("will-navigate", (event, next) => {
    if (!parent && [home, `${origin}/`].includes(next)) return;
    event.preventDefault();
  });
  win.webContents.setWindowOpenHandler(({ url: requested }) => {
    const target = new URL(requested);
    if (!parent && target.pathname.startsWith("/media/wanjing/") && resource(target)?.type === "application/pdf") {
      const reader = new URL(`${origin}/pdf.html`);
      reader.searchParams.set("file", target.pathname);
      reader.searchParams.set("page", new URLSearchParams(target.hash.slice(1)).get("page") || "1");
      openPdf(reader.href, win);
    }
    return { action: "deny" };
  });
  navigate(win, url);
  return win;
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  let mainWindow;
  app.on("second-instance", () => {
    if (mainWindow?.isMinimized()) mainWindow.restore();
    mainWindow?.focus();
  });
  app.whenReady().then(() => {
    const local = session.fromPartition(offlineSession);
    local.protocol.handle("wanjing", serve);
    local.webRequest.onBeforeRequest({ urls: ["http://*/*", "https://*/*", "ws://*/*", "wss://*/*"] },
      (_details, callback) => callback({ cancel: true }));
    mainWindow = openWindow(home);
  });
  app.on("window-all-closed", () => app.quit());
}
