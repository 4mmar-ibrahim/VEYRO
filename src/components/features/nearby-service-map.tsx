"use client";

import "leaflet/dist/leaflet.css";
import * as React from "react";
import type { CircleMarker, LayerGroup, Map as LeafletMap } from "leaflet";
import type { GeoCoordinates } from "@/lib/maps/google-maps";
import type { NearbyService } from "@/lib/maps/nearby-services";
import type { Locale } from "@/types/veyro";

const originColor = "#216acc";
const resultColor = "#be123c";
const selectedRing = "#f59e0b";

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
  const map = React.useRef<LeafletMap | null>(null);
  const layer = React.useRef<LayerGroup | null>(null);
  const pins = React.useRef(new Map<string, CircleMarker>());
  const [sdk, setSdk] = React.useState<typeof import("leaflet") | null>(null);
  const [error, setError] = React.useState(false);
  const ar = locale === "ar";

  React.useEffect(() => {
    let active = true;
    void import("leaflet").then((loaded) => {
      if (active) setSdk(loaded);
    }).catch(() => {
      if (active) setError(true);
    });
    return () => { active = false; };
  }, []);

  React.useEffect(() => {
    if (!sdk || !node.current) return;
    const container = node.current;
    const instance = sdk.map(container, { scrollWheelZoom: false });
    map.current = instance;
    const tiles = sdk.tileLayer(process.env.NEXT_PUBLIC_OSM_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(instance);
    tiles.on("tileerror", () => setError(true));
    tiles.on("tileload", () => setError(false));
    layer.current = sdk.layerGroup().addTo(instance);
    const resize = new ResizeObserver(() => instance.invalidateSize());
    resize.observe(container);
    return () => {
      resize.disconnect();
      instance.remove();
      map.current = null;
      layer.current = null;
    };
  }, [sdk]);

  React.useEffect(() => {
    if (!sdk || !map.current || !layer.current) return;
    const markers = layer.current;
    const start: [number, number] = [origin.lat, origin.lng];
    markers.clearLayers();
    pins.current.clear();
    sdk.circleMarker(start, { radius: 7, color: "#fff", fillColor: originColor, fillOpacity: 1 })
      .bindTooltip(ar ? "نقطة البداية" : "Starting point").addTo(markers);
    const bounds = sdk.latLngBounds([start]);
    for (const place of places) {
      const point: [number, number] = [place.coordinates.lat, place.coordinates.lng];
      bounds.extend(point);
      const pin = sdk.circleMarker(point, { radius: 8, color: "#fff", fillColor: resultColor, fillOpacity: 1 }).addTo(markers);
      const label = document.createElement("span");
      label.textContent = place.name;
      pin.bindTooltip(label);
      pin.on("click", () => onSelect(place.id));
      pins.current.set(place.id, pin);
    }
    map.current.fitBounds(bounds, { padding: [32, 32], maxZoom: 15 });
  }, [ar, sdk, origin, places, onSelect]);

  React.useEffect(() => {
    for (const [id, pin] of pins.current) {
      pin.setRadius(id === selected ? 12 : 8);
      pin.setStyle({ color: id === selected ? selectedRing : "#fff" });
      if (id === selected) pin.bringToFront();
    }
  }, [selected, sdk, origin, places, onSelect]);

  return <div className="isolate overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
    {error && <p role="status" className="p-3 text-sm">
      {ar ? "تحميل الخريطة مش متاح حاليًا. تقدر تستخدم قائمة النتائج." : "The map could not load. You can still use the results list."}
    </p>}
    {!sdk && !error && <p role="status" className="p-3 text-sm">{ar ? "جاري تحميل الخريطة…" : "Loading map…"}</p>}
    <ul aria-label={ar ? "مفتاح علامات الخريطة" : "Map legend"} className="flex flex-wrap gap-x-4 gap-y-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-xs font-medium text-[var(--text-primary)]">
      <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: originColor }} />{ar ? "نقطة البداية" : "Starting point"}</li>
      <li className="flex items-center gap-2"><span aria-hidden className="size-3 rounded-full" style={{ backgroundColor: resultColor }} />{ar ? "مكان في النتائج" : "Place in results"}</li>
      <li className="flex items-center gap-2"><span aria-hidden className="size-4 rounded-full border-[3px]" style={{ backgroundColor: resultColor, borderColor: selectedRing }} />{ar ? "المكان المختار" : "Selected place"}</li>
    </ul>
    <div ref={node} dir="ltr" aria-label={ar ? "خريطة الخدمات القريبة" : "Nearby services map"} className="h-[22rem] w-full lg:h-[30rem]" />
  </div>;
}
