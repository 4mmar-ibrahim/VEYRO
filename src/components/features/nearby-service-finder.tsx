"use client";

import * as React from "react";
import Link from "next/link";
import { Coffee, Fuel, LocateFixed, MapPin, Navigation, Phone, RotateCw, Wrench } from "lucide-react";
import { NearbyServiceMap } from "@/components/features/nearby-service-map";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { GeocodeApiResponse, GeoCoordinates } from "@/lib/maps/google-maps";
import { directionsUrl, nearbyCategories, type MapsAttribution, type NearbyCategory, type NearbyService } from "@/lib/maps/nearby-services";
import type { Locale } from "@/types/veyro";

const categories = {
  mechanics: { en: "Mechanics", ar: "ميكانيكيين", icon: Wrench },
  rest_stops: { en: "Rest stops", ar: "استراحات", icon: Coffee },
  gas_stations: { en: "Gas stations", ar: "محطات بنزين", icon: Fuel },
};
const emptyResults: NearbyService[] = [];
type SearchResult = { key: string; places: NearbyService[]; error?: "config" | "search" };

function Credits({ items }: { items: MapsAttribution[] }) {
  if (!items.length) return null;
  return (
    <ul className="flex flex-wrap gap-x-2 text-[11px] text-[var(--text-secondary)]">
      {items.map((item, index) => <li key={item.name + index}>
        {item.uri ? <a className="underline" href={item.uri} target="_blank" rel="noreferrer">{item.name}</a> : item.name}
      </li>)}
    </ul>
  );
}

function PlacePhoto({ photo }: { photo: NonNullable<NearbyService["photo"]> }) {
  const [missing, setMissing] = React.useState(false);
  if (missing) return null;
  return (
    <figure className="space-y-1">
      {/* The provider's temporary image URL is resolved on demand by our photo endpoint. */}
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img src={photo.path} alt="" width={480} height={240} loading="lazy" onError={() => setMissing(true)}
        className="h-32 w-full rounded-xl object-cover" />
      <Credits items={photo.authors} />
    </figure>
  );
}

export function NearbyServiceFinder({ locale, compact = false }: { locale: Locale; compact?: boolean }) {
  const ar = locale === "ar";
  const t = (en: string, arabic: string) => ar ? arabic : en;
  const [category, setCategory] = React.useState<NearbyCategory>("mechanics");
  const [origin, setOrigin] = React.useState<GeoCoordinates | null>(null);
  const [originLabel, setOriginLabel] = React.useState("");
  const [tracking, setTracking] = React.useState(false);
  const [locationStatus, setLocationStatus] = React.useState<"idle" | "gps" | "address" | "denied" | "not_found">("idle");
  const [address, setAddress] = React.useState("");
  const [attempt, setAttempt] = React.useState(0);
  const [result, setResult] = React.useState<SearchResult | null>(null);
  const [selection, setSelection] = React.useState<{ key: string; id: string } | null>(null);
  const [view, setView] = React.useState<"list" | "map">("list");
  const locationOperation = React.useRef(0);
  const cards = React.useRef(new Map<string, HTMLElement>());
  const key = origin ? `${origin.lat}:${origin.lng}:${category}:${locale}:${attempt}` : "";
  const current = result?.key === key ? result : null;
  const places = current?.places ?? emptyResults;
  const selected = (selection?.key === key ? selection.id : null) ?? places[0]?.id ?? null;
  const selectedPlace = places.find((place) => place.id === selected);
  const number = new Intl.NumberFormat(ar ? "ar-EG" : "en-EG", { maximumFractionDigits: 1 });

  function startGps() {
    locationOperation.current++;
    if (!navigator.geolocation) {
      setLocationStatus("denied");
      return;
    }
    setTracking(true);
    if (!tracking) setLocationStatus("gps");
    else setAttempt((value) => value + 1);
  }

  React.useEffect(() => {
    if (!navigator.geolocation) return;
    let active = true;
    if (!compact) setTracking(true);
    else void navigator.permissions?.query({ name: "geolocation" }).then((permission) => {
      if (active && permission.state === "granted" && locationOperation.current === 0) setTracking(true);
    }).catch(() => {});
    return () => { active = false; };
  }, [compact]);

  React.useEffect(() => {
    if (!tracking) return;
    let active = true;
    let previous: GeoCoordinates | null = null;
    let lastSearch = 0;
    const watch = navigator.geolocation.watchPosition(({ coords }) => {
      if (!active) return;
      const next = { lat: Number(coords.latitude.toFixed(5)), lng: Number(coords.longitude.toFixed(5)) };
      if (!previous || (Date.now() - lastSearch >= 15000 && Math.hypot(previous.lat - next.lat, previous.lng - next.lng) >= 0.002)) {
        previous = next;
        lastSearch = Date.now();
        setOrigin(next);
      }
      setOriginLabel(locale === "ar" ? "موقعك الحالي" : "Current GPS location");
      setLocationStatus("idle");
    }, () => {
      if (!active) return;
      setLocationStatus("denied");
      setTracking(false);
    }, { enableHighAccuracy: true, maximumAge: 20000, timeout: 10000 });
    return () => {
      active = false;
      navigator.geolocation.clearWatch(watch);
    };
  }, [tracking, locale]);

  React.useEffect(() => {
    if (!origin) return;
    const controller = new AbortController();
    void (async () => {
      try {
        const response = await fetch("/api/maps/nearby-services", {
          method: "POST", cache: "no-store", signal: controller.signal,
          headers: { "Content-Type": "application/json" }, body: JSON.stringify({ origin, category, locale }),
        });
        if (!response.ok) {
          if (!controller.signal.aborted) setResult({ key, places: [], error: response.status === 503 ? "config" : "search" });
          return;
        }
        const data = await response.json() as { results: NearbyService[] };
        if (!controller.signal.aborted) setResult({ key, places: data.results });
      } catch {
        if (!controller.signal.aborted) setResult({ key, places: [], error: "search" });
      }
    })();
    return () => controller.abort();
  }, [origin, category, locale, key]);

  async function selectAddress(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!address.trim()) return;
    const operation = ++locationOperation.current;
    setTracking(false);
    setLocationStatus("address");
    try {
      const query = new URLSearchParams({ address: address.trim(), lang: locale });
      const response = await fetch("/api/maps/geocode?" + query, { cache: "no-store", signal: AbortSignal.timeout(10000) });
      const data = await response.json() as GeocodeApiResponse;
      if (operation !== locationOperation.current) return;
      if (!response.ok || !data.ok || data.source !== "google_geocoding" || !data.location) throw new Error("Address unavailable");
      setOrigin({ lat: data.location.lat, lng: data.location.lng });
      setOriginLabel(ar ? data.location.labelAr : data.location.labelEn);
      setLocationStatus("idle");
    } catch {
      if (operation === locationOperation.current) setLocationStatus("not_found");
    }
  }

  const selectPin = React.useCallback((id: string) => {
    setSelection({ key, id });
    if (!matchMedia("(min-width: 1024px)").matches) return;
    requestAnimationFrame(() => {
      const panel = cards.current.get(id);
      panel?.scrollIntoView({ block: "nearest" });
      panel?.focus({ preventScroll: true });
    });
  }, [key]);

  const heading = React.useId();
  const Heading = compact ? "h2" : "h1";
  return (
    <section aria-labelledby={heading} className="space-y-4 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Heading id={heading} className="text-xl font-extrabold">{t("Find nearby services", "الخدمات القريبة منك")}</Heading>
          <p className="mt-1 text-sm text-[var(--text-secondary)]">
            {originLabel || t("Use your GPS or enter a starting address.", "استخدم موقعك أو اكتب عنوان نقطة البداية.")}
          </p>
        </div>
        <Button type="button" variant="outline" onClick={startGps} disabled={locationStatus === "gps"}>
          <LocateFixed aria-hidden className="size-4" />{t("Use my location", "استخدم موقعي")}
        </Button>
      </div>
      <form onSubmit={(event) => void selectAddress(event)} className="flex flex-wrap items-end gap-2">
        <label className="min-w-[11rem] flex-1 space-y-1 text-sm">
          <span>{t("Starting address", "عنوان نقطة البداية")}</span>
          <Input value={address} maxLength={180} onChange={(event) => setAddress(event.target.value)} />
        </label>
        <Button type="submit" variant="outline" disabled={locationStatus === "address" || !address.trim()}>
          {t("Find address", "ابحث عن العنوان")}
        </Button>
      </form>
      {locationStatus !== "idle" && <p role="status" className="text-sm text-[var(--text-secondary)]">
        {locationStatus === "denied" ? t("GPS is unavailable. Enter a starting address above.", "الموقع غير متاح. اكتب عنوان نقطة البداية.") :
          locationStatus === "not_found" ? t("The address could not be found. Try adding the city or street.", "العنوان مش موجود. جرّب تضيف المدينة أو اسم الشارع.") :
            t("Finding your starting point…", "جاري تحديد نقطة البداية…")}
      </p>}
      <div className="flex flex-wrap gap-2" role="group" aria-label={t("Service category", "نوع الخدمة")}>
        {nearbyCategories.map((item) => {
          const Icon = categories[item].icon;
          return <Button type="button" key={item} variant={item === category ? "primary" : "outline"} aria-pressed={item === category}
            onClick={() => setCategory(item)}><Icon aria-hidden className="size-4" />{categories[item][locale]}</Button>;
        })}
        {origin && <Button type="button" variant="ghost" onClick={() => setAttempt((value) => value + 1)} disabled={!current}>
          <RotateCw aria-hidden className="size-4" />{t("Search again", "ابحث تاني")}
        </Button>}
      </div>
      {origin && !current && <p role="status" className="text-sm">{t("Finding nearby places and driving routes…", "جاري البحث عن الأماكن ومسارات القيادة…")}</p>}
      {current?.error && <p role="alert" className="text-sm text-[var(--status-critical-text)]">
        {current.error === "config" ? t("Nearby search is unavailable on this deployment.", "البحث عن الأماكن القريبة مش متاح هنا حاليًا.") :
          t("Google Maps could not complete the nearby search. Try again.", "تعذر البحث في خرائط Google. جرّب تاني.")}
      </p>}
      {current && !current.error && !places.length && <p role="status" className="text-sm">{t("No matching places were found near this starting point.", "مفيش أماكن مطابقة بالقرب من نقطة البداية.")}</p>}
      {!compact && origin && <div className="flex gap-2 lg:hidden" role="group" aria-label={t("Results view", "طريقة العرض")}>
        <Button variant={view === "list" ? "primary" : "outline"} type="button" aria-pressed={view === "list"} onClick={() => setView("list")}>{t("Results", "النتائج")}</Button>
        <Button variant={view === "map" ? "primary" : "outline"} type="button" aria-pressed={view === "map"} onClick={() => setView("map")}>{t("Map", "الخريطة")}</Button>
      </div>}
      <div className={!compact && origin ? "grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.15fr)]" : ""}>
        <div className={`${!compact && view === "map" ? "hidden lg:block" : ""} ${compact ? "grid gap-3 sm:grid-cols-2" : "space-y-3"}`}>
          {origin && places.map((place, index) => {
            const phone = place.phone?.replace(/[^+0-9]/g, "");
            return <article key={place.id} tabIndex={-1} ref={(node) => {
              if (node) cards.current.set(place.id, node);
              else cards.current.delete(place.id);
            }} className={`space-y-2.5 rounded-2xl border p-4 outline-offset-2 ${selected === place.id
              ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]" : "border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]"}`}>
              {place.photo && <PlacePhoto key={place.photo.path} photo={place.photo} />}
              <div className="space-y-1">
                <h3 className="break-words font-extrabold">{place.name}</h3>
                {place.address && <p className="text-sm text-[var(--text-secondary)]">{place.address}</p>}
              </div>
              <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm">
                {place.distanceMeters !== null && <span>{number.format(place.distanceMeters / 1000)} {t("km drive", "كم بالسيارة")}</span>}
                {place.durationSeconds !== null && <span>{number.format(Math.ceil(place.durationSeconds / 60))} {t("min drive", "دقيقة بالسيارة")}</span>}
                {place.distanceMeters === null && <span>{t("Driving distance unavailable", "مسافة القيادة غير متاحة")}</span>}
                {place.rating != null && place.rating > 0 && <span>{number.format(place.rating)} ★{Boolean(place.ratingCount) && ` (${number.format(place.ratingCount!)})`}</span>}
                {place.openNow != null && <span>{place.openNow ? t("Open now", "مفتوح دلوقتي") : t("Closed now", "مغلق دلوقتي")}</span>}
              </div>
              <Credits items={place.attributions} />
              <div className="flex flex-wrap items-center gap-2">
                <Button asChild size="sm" variant={index === 0 ? "primary" : "outline"}><a href={directionsUrl(place, origin)} target="_blank" rel="noreferrer"><Navigation aria-hidden className="size-4" />{t("Get directions", "الاتجاهات")}</a></Button>
                {phone && phone.replace(/\D/g, "").length >= 6 && <Button asChild size="sm" variant="outline">
                  <a href={`tel:${phone}`}><Phone aria-hidden className="size-4" />{t("Call", "اتصل")} <bdi>{place.phone}</bdi></a>
                </Button>}
                {!compact && <Button type="button" size="sm" variant="ghost" aria-pressed={selected === place.id} onClick={() => {
                  setSelection({ key, id: place.id }); setView("map");
                }}><MapPin aria-hidden className="size-4" />{t("Show on map", "عرض على الخريطة")}</Button>}
              </div>
            </article>;
          })}
        </div>
        {!compact && origin && <div className={view === "map" ? "lg:sticky lg:top-20" : "hidden lg:sticky lg:top-20 lg:block"}>
          <NearbyServiceMap locale={locale} origin={origin} places={places} selected={selected} onSelect={selectPin} />
          {selectedPlace && <div className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[var(--border-subtle)] p-3">
            <div className="min-w-0">
              <p className="break-words font-semibold">{selectedPlace.name}</p>
              {selectedPlace.address && <p className="text-xs text-[var(--text-secondary)]">{selectedPlace.address}</p>}
            </div>
            <Button asChild size="sm" variant="outline"><a href={directionsUrl(selectedPlace, origin)} target="_blank" rel="noreferrer">{t("Get directions", "الاتجاهات")}</a></Button>
            <Button type="button" size="sm" variant="ghost" className="lg:hidden" onClick={() => {
              setView("list");
              requestAnimationFrame(() => cards.current.get(selectedPlace.id)?.scrollIntoView({ block: "nearest" }));
            }}>{t("View result", "عرض النتيجة")}</Button>
          </div>}
        </div>}
      </div>
      {places.length > 0 && <div className="flex flex-wrap gap-x-3 text-xs text-[var(--text-secondary)]">
        <span translate="no">Google Maps</span>
        <a href="https://www.google.com/intl/en_US/help/terms_maps/" className="underline" target="_blank" rel="noreferrer">{t("Maps terms", "شروط الخرائط")}</a>
        <a href="https://policies.google.com/privacy" className="underline" target="_blank" rel="noreferrer">{t("Google privacy", "خصوصية Google")}</a>
      </div>}
      <Link href={`/${locale}/driver/${compact ? "nearby" : "workshops"}`} className="inline-flex min-h-10 items-center font-semibold text-[var(--brand-primary)] hover:underline">
        {compact ? t("Explore on the map", "استكشف على الخريطة") : t("Browse bookable workshops", "شوف الورش المتاحة للحجز")}
      </Link>
    </section>
  );
}
