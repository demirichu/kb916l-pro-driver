let toastHandler = null;

export function registerToastHandler(fn) {
  toastHandler = fn;
}

export function log(msg, type = 'info') {
  const ts = new Date().toLocaleTimeString();
  if (type === 'error') console.error(`[${ts}] ${msg}`);
  else if (type === 'warn') console.warn(`[${ts}] ${msg}`);
  else console.debug(`[${ts}] ${msg}`);
}

export function devWarn(msg) {
  console.warn(`[${new Date().toLocaleTimeString()}] [DEV WARNING] ${msg}`);
}

export function showToast(msg, type = 'info', durationMs = 3000) {
  if (toastHandler) {
    toastHandler(msg, type, durationMs);
  } else {
    log(`[TOAST:${type}] ${msg}`, type === 'error' ? 'error' : 'info');
  }
}
