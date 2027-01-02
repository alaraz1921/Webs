import { supabaseUrl, publicKey } from "./config.js";

const sessionKey = "gpsloc.auth.session";
export const startedKey = "gpsloc.auth.started-at";
const lifetime = 7 * 24 * 60 * 60 * 1000;
const fallback = new Map();

function read(key) {
  try { return localStorage.getItem(key); }
  catch { return fallback.get(key) ?? null; }
}

function write(key, value) {
  try { localStorage.setItem(key, value); }
  catch { fallback.set(key, value); }
}

function remove(key) {
  fallback.delete(key);
  try { localStorage.removeItem(key); }
  catch { /* La sesión solo existe en memoria. */ }
}

export function remainingTime() {
  const started = Number(read(startedKey));
  const now = Date.now();
  if (!Number.isSafeInteger(started) || started <= 0 || started > now) return 0;
  return Math.max(0, lifetime - (now - started));
}

export function clearSession() {
  remove(sessionKey);
  remove(startedKey);
}

const storage = {
  getItem(key) {
    if (key === sessionKey && remainingTime() === 0) clearSession();
    return read(key);
  },
  setItem(key, value) {
    if (key === sessionKey) {
      if (read(startedKey) && remainingTime() === 0) {
        clearSession();
        return;
      }
      if (!read(startedKey)) write(startedKey, String(Date.now()));
    }
    write(key, value);
  },
  removeItem(key) {
    if (key === sessionKey) clearSession();
    else remove(key);
  }
};

export const db = window.supabase?.createClient(supabaseUrl, publicKey, {
  auth: {
    storage, storageKey: sessionKey, persistSession: true,
    autoRefreshToken: true, detectSessionInUrl: false
  }
});
