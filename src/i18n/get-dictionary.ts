import type { Locale } from "@/types/veyro";
import { ar } from "./dictionaries/ar";
import { en, type Dictionary } from "./dictionaries/en";

// Structural type ensuring Arabic and English dictionaries always match keys.
type DeepStringify<T> = {
  [K in keyof T]: T[K] extends string ? string : DeepStringify<T[K]>;
};

export type AppDictionary = DeepStringify<Dictionary>;

const dictionaries: Record<Locale, AppDictionary> = {
  en,
  ar,
};

export function getDictionary(locale: Locale): AppDictionary {
  return dictionaries[locale];
}
