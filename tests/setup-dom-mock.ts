import assert from "node:assert/strict";
import { DataLayerError } from "@/lib/data/rules";

const lsMap = new Map<string, string>();
let cookieJar = "";

export function installDomPersistenceMock(): void {
  const g = globalThis as unknown as Record<string, unknown>;
  g.window = {
    localStorage: {
      getItem: (k: string) => lsMap.get(k) ?? null,
      setItem: (k: string, v: string) => {
        lsMap.set(k, v);
      },
      removeItem: (k: string) => {
        lsMap.delete(k);
      },
    },
  };

  g.document = {
    get cookie() {
      return cookieJar;
    },
    set cookie(val: string) {
      const [pair] = val.split(";");
      if (!pair) return;
      const eq = pair.indexOf("=");
      if (eq === -1) return;
      const name = pair.slice(0, eq).trim();
      const value = pair.slice(eq + 1);
      const map = new Map<string, string>();
      for (const part of cookieJar.split(";")) {
        const trimmed = part.trim();
        if (!trimmed) continue;
        const idx = trimmed.indexOf("=");
        if (idx !== -1) {
          map.set(trimmed.slice(0, idx), trimmed.slice(idx + 1));
        }
      }
      if (val.includes("max-age=0") || value === "") {
        map.delete(name);
      } else {
        map.set(name, value);
      }
      cookieJar = Array.from(map.entries())
        .map(([k, v]) => `${k}=${v}`)
        .join("; ");
    },
  };
}

export function resetMockStorage(): void {
  lsMap.clear();
  cookieJar = "";
}

export function getRawLocalStorageMap(): Map<string, string> {
  return lsMap;
}

export async function expectDataError(
  fn: () => Promise<unknown>,
  expectedCode: DataLayerError["code"],
  label: string,
): Promise<void> {
  let caught: unknown;
  try {
    await fn();
  } catch (err) {
    caught = err;
  }
  assert.ok(
    caught instanceof DataLayerError,
    `${label}: expected DataLayerError, got ${String(caught)}`,
  );
  assert.equal(caught.code, expectedCode, `${label}: expected ${expectedCode}`);
}
