import { isIP } from "node:net";

export function validAddressList(raw: string) {
  return raw.split(",").every((entry) => {
    const [address, prefix, ...extra] = entry.trim().split("/");
    const family = isIP(address ?? "");
    return family > 0 && !extra.length &&
      (prefix === undefined || (/^\d+$/.test(prefix) && Number(prefix) <= (family === 4 ? 32 : 128)));
  });
}

export function validWeekdays(raw: string) {
  return /^(?:[1-7],)*[1-7]$/.test(raw);
}

export function validHours(raw: string) {
  const parts = raw.split("-");
  return parts.length === 2 && parts.every((part) => /^(?:[01]\d|2[0-3]):[0-5]\d$/.test(part)) &&
    parts[0]! < parts[1]!;
}
