const PREFIX = 'pg:';
const LEGACY_PREFIX = 'ln:';

export function getPref(key: string): string | null {
  return localStorage.getItem(PREFIX + key) ?? localStorage.getItem(LEGACY_PREFIX + key);
}

export function setPref(key: string, value: string): void {
  localStorage.setItem(PREFIX + key, value);
  localStorage.removeItem(LEGACY_PREFIX + key);
}

export function migrateLegacyPrefs(): void {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key?.startsWith(LEGACY_PREFIX)) keys.push(key);
    }
    for (const key of keys) {
      const next = PREFIX + key.slice(LEGACY_PREFIX.length);
      const value = localStorage.getItem(key);
      if (value !== null && localStorage.getItem(next) === null) {
        localStorage.setItem(next, value);
      }
      localStorage.removeItem(key);
    }
  } catch {
    // storage unavailable
  }
}
