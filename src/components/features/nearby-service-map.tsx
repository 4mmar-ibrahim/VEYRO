"use client";

import * as React from "react";
import { loadGoogleMapsSdk } from "./google-providers-map";
import type { GeoCoordinates } from "@/lib/maps/google-maps";
import type { NearbyService } from "@/lib/maps/nearby-services";
import type { Locale } from "@/types/veyro";

type MapsSdk = NonNullable<Window["google"]>["maps"];

export function NearbyServiceMap({
  locale, origin, places, selected, onSelect,
}: {
  locale: Locale;
  origin: GeoCoordinates;
  places: NearbyService[];
  selected: string | null;
  onSelect: (id: string) => void;
}) {
  const node = React.useRef<HTMLDivElement>(null);
  const map = React.useRef<InstanceType<MapsSdk["Map"]> | null>(null);
  const markers = React.useRef(new Map<string, InstanceType<MapsSdk["Marker"]>>());
  const [status, setStatus] = React.useState<"loading" | "ready" | "error">("loading");
  const key = process.env.NEXT_PUBLIC_GOOGLE_MAPS_API_KEY?.trim();
  const ar = locale === "ar";

  React.useEffect(() => {
    let active = true;
    const authenticationFailed = () => setStatus("error");
    window.addEventListener("veyro:maps-auth-failure", authenticationFailed);
    void loadGoogleMapsSdk(key ?? "", locale).then((ready) => {
      if (active) setStatus(ready ? "ready" : "error");
    });
    return () => {
      active = false;
      window.removeEventListener("veyro:maps-auth-failure", authenticationFailed);
    };
  }, [key, locale]);

  React.useEffect(() => {
    const sdk = window.google?.maps;
    if (status !== "ready" || !node.current || !sdk) return;
    map.current ??= new sdk.Map(node.current, {
      center: origin, zoom: 13, streetViewControl: false, mapTypeControl: false, fullscreenControl: false,
    });
    const instance = map.current;
    const start = new sdk.Marker({
      map: instance, position: origin, title: ar ? "نقطة البداية" : "Search origin",
      icon: { path: sdk.SymbolPath.CIRCLE, scale: 7, fillColor: "#1a65ca", fillOpacity: 1, strokeColor: "#fff", strokeWeight: 2 },
    });
    const pins = new Map(places.map((place, index) => {
      const pin = new sdk.Marker({ map: instance, position: place.coordinates, title: place.name, label: String(index + 1) });
      pin.addListener("click", () => onSelect(place.id));
      return [place.id, pin] as const;
    }));
    markers.current = pins;
    const fit = () => {
      if (!node.current?.clientWidth) return;
      if (!places.length) {
        instance.setCenter(origin);
        return;
      }
      const positions = [origin, ...places.map((place) => place.coordinates)];
      instance.fitBounds({
        north: Math.max(...positions.map((position) => position.lat)),
        south: Math.min(...positions.map((position) => position.lat)),
        east: Math.max(...positions.map((position) => position.lng)),
        west: Math.min(...positions.map((position) => position.lng)),
      }, 45);
    };
    fit();
    const resize = new ResizeObserver(fit);
    resize.observe(node.current);
    return () => {
      resize.disconnect();
      start.setMap(null);
      pins.forEach((pin) => pin.setMap(null));
      markers.current = new Map();
    };
  }, [ar, onSelect, origin, places, status]);

  React.useEffect(() => {
    const sdk = window.google?.maps;
    if (!sdk || status !== "ready") return;
    markers.current.forEach((pin, id) => {
      pin.setZIndex(id === selected ? 1000 : 1);
      pin.setIcon(id === selected
        ? { path: sdk.SymbolPath.CIRCLE, scale: 15, fillColor: "#a6d2ff", fillOpacity: 1, strokeColor: "#144d94", strokeWeight: 3 }
        : undefined);
    });
  }, [selected, places, origin, status]);

  if (status === "error") return <p role="status" className="rounded-2xl border border-[var(--border-subtle)] p-4 text-sm">
    {ar ? "الخريطة غير متاحة حاليًا. تقدر تستخدم قائمة النتائج والاتجاهات." : "The map is unavailable. The results list and directions are still available."}
  </p>;
  return <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
    {status === "loading" && <p role="status" className="p-3 text-sm">{ar ? "جاري تحميل الخريطة…" : "Loading map…"}</p>}
    <div ref={node} aria-label={ar ? "خريطة الخدمات القريبة" : "Nearby services map"} className="h-[22rem] w-full lg:h-[30rem]" />
  </div>;
}
