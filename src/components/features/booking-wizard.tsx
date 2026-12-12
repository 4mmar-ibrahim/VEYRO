"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  ArrowRight,
  Banknote,
  Calendar,
  Check,
  CheckCircle2,
  Clock,
  CreditCard,
  Crosshair,
  Loader2,
  MapPin,
  Plus,
  Sparkles,
  User,
  Wrench,
} from "lucide-react";
import type {
  AutocompleteApiResponse,
  PlaceSuggestion,
} from "@/app/api/maps/autocomplete/route";
import { detectCurrentLocationAndAddress } from "@/lib/maps/client-locate";
import {
  DEFAULT_USER_LOCATION,
  formatDistanceLabel,
  sortMechanicsByDistance,
} from "@/lib/maps/google-maps";
import { isApiMode } from "@/lib/data/repository-mode";
import { useFeedback } from "@/components/shared/feedback-provider";
import { LoadingState } from "@/components/shared/states";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { AppDictionary } from "@/i18n/get-dictionary";
import {
  consumerAccountService,
  consumerBookingService,
  mechanicDirectoryService,
} from "@/lib/data/consumer-services";
import { DataLayerError } from "@/lib/data/rules";
import { driverService, publicServicesService } from "@/lib/data/services";
import type {
  ConsumerBookingRecord,
  ConsumerServicePackage,
  Locale,
  MechanicProfileRecord,
  SavedAddressRecord,
  SavedPaymentCardRecord,
  VehicleWithLatestScan,
} from "@/types/veyro";

interface BookingWizardProps {
  locale: Locale;
  dict: AppDictionary;
}

const TIME_SLOTS = [
  "09:00 AM",
  "10:00 AM",
  "11:00 AM",
  "12:00 PM",
  "02:00 PM",
  "04:00 PM",
];

function getUpcomingDays(): { iso: string; labelEn: string; labelAr: string }[] {
  const days: { iso: string; labelEn: string; labelAr: string }[] = [];
  const cairoDate = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format(new Date());
  const base = Date.parse(cairoDate + "T12:00:00Z");
  for (let i = 0; i < 6; i++) {
    const d = new Date(base + i * 86_400_000);
    const iso = d.toISOString().slice(0, 10);
    const labelEn =
      i === 0
        ? "Today"
        : i === 1
          ? "Tomorrow"
          : d.toLocaleDateString("en-US", {
              timeZone: "Africa/Cairo",
              weekday: "short",
              day: "numeric",
              month: "short",
            });
    const labelAr =
      i === 0
        ? "اليوم"
        : i === 1
          ? "غداً"
          : d.toLocaleDateString("ar-EG", {
              timeZone: "Africa/Cairo",
              weekday: "short",
              day: "numeric",
              month: "short",
            });
    days.push({ iso, labelEn, labelAr });
  }
  return days;
}

export function BookingWizard({ locale }: BookingWizardProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { notify } = useFeedback();
  const isAr = locale === "ar";
  const ForwardArrow = isAr ? ArrowLeft : ArrowRight;
  const BackArrow = isAr ? ArrowRight : ArrowLeft;

  const preselectedServiceId = searchParams.get("serviceId");
  const apiMode = isApiMode();
  const requestId = React.useRef<string | null>(null);
  const [loadError, setLoadError] = React.useState(false);
  const [loadAttempt, retryLoad] = React.useReducer((attempt: number) => attempt + 1, 0);
  const preselectedMechanicId = searchParams.get("mechanicId");
  const preselectedVehicleId = searchParams.get("vehicleId");

  const [loading, setLoading] = React.useState(true);
  const [step, setStep] = React.useState(1);
  const submitLock = React.useRef(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [confirmedBooking, setConfirmedBooking] =
    React.useState<ConsumerBookingRecord | null>(null);

  const [vehicles, setVehicles] = React.useState<VehicleWithLatestScan[]>([]);
  const [serviceOptions, setServiceOptions] = React.useState<
    ConsumerServicePackage[]
  >([]);
  const [mechanics, setMechanics] = React.useState<MechanicProfileRecord[]>([]);
  const [addresses, setAddresses] = React.useState<SavedAddressRecord[]>([]);
  const [cards, setCards] = React.useState<SavedPaymentCardRecord[]>([]);

  // Form selections
  const [selectedVehicleId, setSelectedVehicleId] = React.useState("");
  const [selectedServiceId, setSelectedServiceId] = React.useState("");
  const [selectedMechanicId, setSelectedMechanicId] = React.useState("");
  const upcomingDays = React.useMemo(() => getUpcomingDays(), []);
  const [selectedDateIso, setSelectedDateIso] = React.useState(
    upcomingDays[0]?.iso ?? "2026-12-07",
  );
  const [selectedTimeSlot, setSelectedTimeSlot] = React.useState("11:00 AM");
  const [locationType, setLocationType] = React.useState<
    "my_location" | "workshop"
  >("my_location");
  const [addressText, setAddressText] = React.useState(
    "14 Abbas El-Akkad St, Nasr City, Cairo",
  );
  const [locationNotes, setLocationNotes] = React.useState("");
  const [paymentMethod, setPaymentMethod] = React.useState<"cash" | "card">(
    "cash",
  );
  const [selectedCardLast4, setSelectedCardLast4] = React.useState("4242");
  const [locatingBookingGps, setLocatingBookingGps] = React.useState(false);
  const [addressSuggestions, setAddressSuggestions] = React.useState<
    PlaceSuggestion[]
  >([]);
  const [showAddrSuggestions, setShowAddrSuggestions] = React.useState(false);

  React.useEffect(() => {
    const q = addressText.trim();
    if (!showAddrSuggestions || q.length < 3) {
      setAddressSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      try {
        const res = await fetch(
          `/api/maps/autocomplete?input=${encodeURIComponent(q)}&lang=${locale}`,
          { cache: "no-store", signal: controller.signal },
        );
        if (!res.ok) return;
        const json = (await res.json()) as AutocompleteApiResponse;
        setAddressSuggestions(json.suggestions ?? []);
      } catch {
        // Ignore aborted keystrokes
      }
    }, 280);
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [addressText, locale, showAddrSuggestions]);

  const handleSelectAddressSuggestion = React.useCallback(
    async (item: PlaceSuggestion) => {
      setShowAddrSuggestions(false);
      setAddressSuggestions([]);
      if (item.placeId) {
        try {
          const res = await fetch(
            `/api/maps/autocomplete?placeId=${encodeURIComponent(item.placeId)}&lang=${locale}`,
            { cache: "no-store" },
          );
          const json = (await res.json()) as AutocompleteApiResponse;
          if (json.resolved) {
            const label = isAr ? json.resolved.labelAr : json.resolved.labelEn;
            setAddressText(label);
            const sorted = sortMechanicsByDistance(mechanics, {
              lat: json.resolved.lat,
              lng: json.resolved.lng,
            });
            setMechanics(sorted);
            if (sorted[0]) setSelectedMechanicId(sorted[0].id);
          }
        } catch {
          setAddressText(`${item.title}، ${item.subtitle}`);
        }
        return;
      }

      const full = isAr
        ? `${item.title}، ${item.subtitle}`
        : `${item.title}, ${item.subtitle}`;
      setAddressText(full);
      if (typeof item.lat === "number" && typeof item.lng === "number") {
        const sorted = sortMechanicsByDistance(mechanics, {
          lat: item.lat,
          lng: item.lng,
        });
        setMechanics(sorted);
        if (sorted[0]) setSelectedMechanicId(sorted[0].id);
      }
    },
    [isAr, locale, mechanics],
  );

  const handleUseBookingGps = React.useCallback(async () => {
    setLocatingBookingGps(true);
    try {
      const detected = await detectCurrentLocationAndAddress(locale);

      if (!detected.ok) {
        notify({
          tone: "error",
          title: isAr
            ? "تعذر قراءة موقع الـ GPS الفعلي"
            : "Could not read live GPS location",
          description:
            detected.errorCode === "PERMISSION_DENIED"
              ? isAr
                ? "فعّل إذن الموقع في المتصفح (Allow) أو اكتب اسم شارعك للاختيار من الاقتراحات."
                : "Enable browser location permission (Allow) or type your street below."
              : detected.errorCode === "INSECURE_ORIGIN"
                ? isAr
                  ? "يتطلب الـ GPS فتح الموقع عبر HTTPS أو localhost؛ يمكنك كتابة اسم الشارع في الحقل لاختياره بدقة."
                  : "Live GPS requires HTTPS or localhost; type your street below to select accurately."
                : isAr
                  ? "الجهاز لم يُرسل إشارة GPS دقيقة. اكتب اسم الشارع أو المنطقة في خانة العنوان بالأسفل."
                  : "No exact GPS signal on this device. Start typing your street below to pick your exact address.",
        });
        return;
      }

      const sortedMechs = sortMechanicsByDistance(mechanics, {
        lat: detected.lat,
        lng: detected.lng,
      });
      setMechanics(sortedMechs);
      if (sortedMechs[0]) {
        setSelectedMechanicId(sortedMechs[0].id);
      }

      const resolvedAddr = isAr ? detected.labelAr : detected.labelEn;
      setAddressText(resolvedAddr);
      notify({
        tone: "success",
        title: isAr
          ? "تم تحديد موقعك الفعلي وأقرب ميكانيكي"
          : "Live address & nearest mechanic updated",
        description: resolvedAddr,
      });
    } finally {
      setLocatingBookingGps(false);
    }
  }, [isAr, locale, mechanics, notify]);

  // Add Vehicle Modal (Matches Dashboard-9)
  const [addVehicleOpen, setAddVehicleOpen] = React.useState(false);
  const [carMake, setCarMake] = React.useState("");
  const [carModel, setCarModel] = React.useState("");
  const [carYear, setCarYear] = React.useState("2020");
  const [carPlate, setCarPlate] = React.useState("");

  // Add Card Modal
  const [addCardOpen, setAddCardOpen] = React.useState(false);
  const [cardHolder, setCardHolder] = React.useState("");
  const [cardNum, setCardNum] = React.useState("");
  const [cardExp, setCardExp] = React.useState("12/29");

  React.useEffect(() => {
    let active = true;
    setLoadError(false);
    setLoading(true);
    void Promise.all([
      driverService.getWorkspace(),
      apiMode ? [] : mechanicDirectoryService.listServicePackages(),
      publicServicesService.listPublishedServices({}),
      apiMode ? [] : mechanicDirectoryService.listMechanics(),
      consumerAccountService.listAddresses(),
      consumerAccountService.listCards(),
    ])
      .then(([ws, pkgs, pubDir, mechs, addrs, savedCards]) => {
        if (!active) return;
        setVehicles(ws.vehicles);
        const combinedServices: ConsumerServicePackage[] = [
          ...pkgs,
          ...(apiMode ? pubDir.services : pubDir.services.slice(0, 4)).map(publicServicesService.toBookingOption),
        ];
        setServiceOptions(combinedServices);
        const sortedMechs = sortMechanicsByDistance(mechs, DEFAULT_USER_LOCATION);
        setMechanics(sortedMechs);
        setAddresses(addrs);
        setCards(savedCards);

        const initVeh =
          (preselectedVehicleId &&
            ws.vehicles.find((v) => v.id === preselectedVehicleId)?.id) ||
          ws.activeVehicleId ||
          ws.vehicles[0]?.id ||
          "";
        setSelectedVehicleId(initVeh);

        const initSvc = preselectedServiceId
          ? (combinedServices.find((s) => s.id === preselectedServiceId)?.id ?? "")
          : (combinedServices[0]?.id ?? "");
        setSelectedServiceId(initSvc);

        const initMech =
          (preselectedMechanicId &&
            sortedMechs.find((m) => m.id === preselectedMechanicId)?.id) ||
          sortedMechs[0]?.id ||
          "";
        setSelectedMechanicId(initMech);

        if (addrs[0]) {
          setAddressText(`${addrs[0].addressLine}, ${addrs[0].city}`);
        }
        if (savedCards[0]) {
          setSelectedCardLast4(savedCards[0].last4);
        }
      })
      .catch(() => {
        if (active) setLoadError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [apiMode, loadAttempt, preselectedMechanicId, preselectedServiceId, preselectedVehicleId]);

  const selectedVehicle =
    vehicles.find((v) => v.id === selectedVehicleId) ?? null;
  const [availability, setAvailability] = React.useState<{ key: string; unavailable: string[]; error?: boolean } | null>(null);
  const availabilityKey = selectedServiceId + ":" + selectedDateIso;
  const availabilityCurrent = availability?.key === availabilityKey ? availability : null;
  React.useEffect(() => {
    if (!apiMode || !selectedServiceId || !selectedDateIso || step !== 3) return;
    let live = true;
    void consumerBookingService.unavailableSlots(selectedServiceId, selectedDateIso).then(
      (unavailable) => { if (live) setAvailability({ key: availabilityKey, unavailable }); },
      () => { if (live) setAvailability({ key: availabilityKey, unavailable: [], error: true }); },
    );
    return () => { live = false; };
  }, [apiMode, availabilityKey, selectedServiceId, selectedDateIso, step]);

  const selectedService =
    serviceOptions.find((s) => s.id === selectedServiceId) ?? null;
  const selectedMechanic =
    mechanics.find((m) => m.id === selectedMechanicId) ?? mechanics[0] ?? null;

  const basePrice = selectedService?.fromPriceEgp ?? 550;
  const serviceFee = 50;
  const totalEgp = basePrice + serviceFee;

  const handleSaveQuickVehicle = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const created = await driverService.createVehicle({
        make: carMake.trim(),
        model: carModel.trim(),
        year: Number(carYear) || 2020,
        plateNumber: carPlate.trim() || "FDS-2349",
        mileageKm: 25000,
        fuelType: { en: "Gasoline 95", ar: "بنزين ٩٥" },
        obdPaired: false,
        setAsActive: true,
      });
      const ws = await driverService.getWorkspace();
      setVehicles(ws.vehicles);
      setSelectedVehicleId(created.id);
      setAddVehicleOpen(false);
      setCarMake("");
      setCarModel("");
      setCarPlate("");
      notify({
        tone: "success",
        title: isAr ? "تمت إضافة السيارة" : "Vehicle added",
      });
    } catch (error) {
      notify({
        tone: "error",
        title: isAr ? "تحقق من بيانات السيارة" : "Check vehicle details",
        description:
          error instanceof DataLayerError
            ? error.localizedMessage[locale]
            : undefined,
      });
    }
  };

  const handleSaveDemoCard = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const card = await consumerAccountService.addCard({
        brand: "Visa",
        holderName: cardHolder,
        cardNumber: cardNum,
        expiry: cardExp,
      });
      const updated = await consumerAccountService.listCards();
      setCards(updated);
      setSelectedCardLast4(card.last4);
      setPaymentMethod("card");
      setAddCardOpen(false);
      setCardNum("");
      notify({
        tone: "success",
        title: isAr ? "تمت إضافة البطاقة" : "Demo card saved",
      });
    } catch (error) {
      notify({
        tone: "error",
        title: isAr ? "أدخل رقم بطاقة تجريبي صحيح" : "Check card number",
        description:
          error instanceof DataLayerError
            ? error.localizedMessage[locale]
            : undefined,
      });
    }
  };

  const handleConfirmBooking = async () => {
    if (submitLock.current) return;
    submitLock.current = true;
    setSubmitting(true);
    try {
      requestId.current ??= crypto.randomUUID();
      const created = await consumerBookingService.createBooking({
        requestId: requestId.current,
        vehicleId: selectedVehicleId,
        serviceId: selectedServiceId,
        mechanicId: selectedMechanicId,
        scheduledDateIso: selectedDateIso,
        scheduledTimeSlot: selectedTimeSlot,
        locationType,
        addressText,
        locationNotes,
        paymentMethod,
        cardLast4: paymentMethod === "card" ? selectedCardLast4 : undefined,
      });
      setConfirmedBooking(created);
      notify({
        tone: "success",
        title: created.status === "pending" ? (isAr ? "تم إرسال الطلب" : "Booking request sent") : (isAr ? "تم تأكيد الحجز" : "Booking confirmed"),
      });
    } catch (error) {
      notify({
        tone: "error",
        title: isAr ? "تعذر تأكيد الحجز" : "Could not complete booking",
        description:
          error instanceof DataLayerError
            ? error.localizedMessage[locale]
            : undefined,
      });
    } finally {
      submitLock.current = false;
      setSubmitting(false);
    }
  };

  if (loadError) {
    return (
      <div role="alert" className="space-y-3">
        <p>{isAr ? "تعذر تحميل الحجز. حاول مرة أخرى." : "Booking could not load. Try again."}</p>
        <Button onClick={retryLoad}>{isAr ? "إعادة المحاولة" : "Retry"}</Button>
      </div>
    );
  }

  if (loading) {
    return <LoadingState rows={5} />;
  }

  // CONFIRMED SCREEN (Matches Untitled.pdf "Booking confirmed! #VYR1024")
  if (confirmedBooking) {
    return (
      <div className="mx-auto max-w-lg rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-6 text-center shadow-[var(--shadow-sm)] sm:p-8">
        <div className="mx-auto flex size-16 items-center justify-center rounded-full bg-[var(--status-healthy-bg)] text-[var(--status-healthy-text)]">
          <CheckCircle2 className="size-9" />
        </div>
        <h1 className="mt-4 text-2xl font-extrabold">
          {confirmedBooking.status === "pending" ? (isAr ? "تم إرسال طلب الحجز" : "Booking request sent") : (isAr ? "تم تأكيد الحجز!" : "Booking confirmed!") }
        </h1>
        <p className="mt-1 text-base font-bold text-[var(--brand-primary)]" dir="ltr">
          {confirmedBooking.bookingNumber}
        </p>
        <p className="mt-2 text-sm text-[var(--text-muted)]">
          {confirmedBooking.status === "pending" ? (isAr ? "في انتظار قبول الورشة." : "Waiting for the workshop to accept.") : confirmedBooking.mechanicName[locale]}
        </p>

        <div className="mt-6 space-y-2.5 rounded-2xl bg-[var(--bg-surface-subtle)] p-4 text-start text-sm">
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "المركبة" : "Vehicle"}
            </span>
            <span className="font-bold">{confirmedBooking.vehicleLabel}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "الخدمة" : "Service"}
            </span>
            <span className="font-bold">
              {confirmedBooking.serviceTitle[locale]}
            </span>
          </div>
          <div className="flex justify-between">
            <span className="text-[var(--text-muted)]">
              {isAr ? "الموعد" : "When"}
            </span>
            <span className="font-bold" dir="ltr">
              {confirmedBooking.scheduledDateIso} ·{" "}
              {confirmedBooking.scheduledTimeSlot}
            </span>
          </div>
          <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2">
            <span className="font-bold">
              {isAr ? "الإجمالي التقديري" : "Estimated total"}
            </span>
            <span className="font-extrabold text-[var(--brand-primary)]">
              {confirmedBooking.totalEgp} EGP
            </span>
          </div>
        </div>

        <div className="mt-6 grid gap-2.5">
          <Button asChild className="h-12 rounded-2xl text-base font-bold">
            <Link href={`/${locale}/driver/bookings/${confirmedBooking.id}`}>
              {isAr ? "تتبع الخدمة" : "Track service"}
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            className="h-11 rounded-2xl text-sm font-bold"
          >
            <Link href={`/${locale}/driver`}>
              {isAr ? "العودة للرئيسية" : "Back to home"}
            </Link>
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full min-w-0 max-w-2xl space-y-5">
      {/* Top Wizard Header */}
      <div className="flex items-center justify-between gap-3">
        <button
          type="button"
          onClick={() => (step > 1 ? setStep(step - 1) : router.back())}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-1.5 text-xs font-bold text-[var(--text-primary)] shadow-2xs transition-colors hover:border-[var(--brand-primary)] hover:text-[var(--brand-primary)]"
        >
          <BackArrow className="size-3.5" />
          <span>{isAr ? "رجوع" : "Back"}</span>
        </button>
        <span className="rounded-full bg-[var(--brand-soft)] px-3 py-1 text-[11px] font-extrabold tracking-wide text-[var(--brand-soft-text)]">
          {isAr ? `الخطوة ${step} من 6` : `Step ${step} of 6`}
        </span>
      </div>

      {/* Step Progress Bar */}
      <div className="grid grid-cols-6 gap-1.5">
        {[1, 2, 3, 4, 5, 6].map((idx) => (
          <div
            key={idx}
            className={`h-1.5 rounded-full transition-colors ${
              idx <= step
                ? "bg-[var(--brand-primary)]"
                : "bg-[var(--bg-surface-muted)]"
            }`}
          />
        ))}
      </div>

      {/* STEP 1: VEHICLE SELECTION */}
      {step === 1 ? (
        <div className="min-w-0 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h1 className="text-xl font-extrabold sm:text-2xl">
              {isAr ? "اختر سيارتك" : "Choose your vehicle"}
            </h1>
            <Button asChild variant="outline" size="sm">
              <Link href={`/${locale}/driver/vehicles`}>{isAr ? "إدارة العربيات" : "Manage vehicles"}</Link>
            </Button>
          </div>

          <div className="grid min-w-0 grid-cols-1 gap-2.5 sm:grid-cols-2 sm:gap-3">
            {vehicles.map((veh) => {
              const active = veh.id === selectedVehicleId;
              return (
                <button
                  key={veh.id}
                  type="button"
                  onClick={() => setSelectedVehicleId(veh.id)}
                  className={`flex w-full min-w-0 cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 text-start transition-all ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/55 shadow-[var(--shadow-sm)] ring-1 ring-[var(--brand-primary)]/20"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--brand-primary)]/40"
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 ${
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-[var(--text-muted)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      {active ? <Check className="size-3" /> : null}
                    </span>
                    <div className="min-w-0">
                      <p className="truncate text-sm font-extrabold text-[var(--text-primary)] sm:text-base">
                        {veh.makeModel} {veh.year}
                      </p>
                      <p
                        className="truncate text-xs font-semibold text-[var(--text-muted)]"
                        dir="ltr"
                      >
                        {veh.plateNumber || veh.id}
                      </p>
                    </div>
                  </div>
                  <div className="w-16 shrink-0 overflow-hidden rounded-xl border border-[var(--border-subtle)]/70 bg-white p-1 dark:bg-slate-800 sm:w-20">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      src="/images/vehicles/corolla-sedan.png"
                      alt={veh.makeModel}
                      className="h-11 w-full object-contain"
                    />
                  </div>
                </button>
              );
            })}
          </div>

          <button
            type="button"
            onClick={() => setAddVehicleOpen(true)}
            className="flex h-11 w-full cursor-pointer items-center justify-center gap-2 rounded-2xl border border-dashed border-[var(--brand-soft-border)] bg-[var(--brand-soft)]/55 text-sm font-bold text-[var(--brand-soft-text)] transition-colors hover:bg-[var(--brand-soft)]"
          >
            <Plus className="size-4" />
            <span>{isAr ? "إضافة مركبة جديدة" : "Add a vehicle"}</span>
          </button>

          <Button
            type="button"
            disabled={!selectedVehicleId}
            onClick={() => setStep(2)}
            className="h-12 w-full rounded-2xl text-base font-bold shadow-[var(--shadow-sm)]"
          >
            <span>{isAr ? "متابعة" : "Continue"}</span>
            <ForwardArrow className="size-4" />
          </Button>
        </div>
      ) : null}

      {/* STEP 2: SELECT SERVICE (Compact 2-Col Rectangular Grid) */}
      {step === 2 ? (
        <div className="min-w-0 space-y-4">
          <div className="space-y-0.5">
            <h1 className="text-xl font-extrabold sm:text-2xl">
              {isAr ? "اختر الخدمة المطلوبة" : "Select a service"}
            </h1>
            <p className="text-xs text-[var(--text-muted)]">
              {isAr
                ? "اختر نوع الخدمة لعرض المواعيد والمراكز المتاحة"
                : "Pick the service you need to see available slots and mechanics"}
            </p>
          </div>

          {preselectedServiceId && serviceOptions.length > 0 &&
          !serviceOptions.some((service) => service.id === preselectedServiceId) ? (
            <p role="status" className="text-sm text-[var(--text-muted)]">
              {isAr ? "الخدمة اللي فتحتها غير متاحة للحجز حالياً. اختار خدمة من القائمة." : "The requested service is unavailable. Choose another service from the list."}
            </p>
          ) : null}
          {serviceOptions.length === 0 ? (
            <div className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4">
              <p>{isAr ? "مفيش خدمات منشورة متاحة للحجز حالياً. الخدمات بتظهر بعد مراجعتها ونشرها من مراكز الخدمة." : "No published services are available for booking yet. Services appear after review and publication by a workshop."}</p>
              <Button asChild variant="secondary">
                <Link href={`/${locale}/driver/workshops`}>{isAr ? "دليل مراكز الخدمة" : "Workshop directory"}</Link>
              </Button>
            </div>
          ) : null}
          <div className="grid min-w-0 grid-cols-2 gap-2.5 sm:grid-cols-3 sm:gap-3">
            {serviceOptions.map((svc) => {
              const active = svc.id === selectedServiceId;
              return (
                <button
                  key={svc.id}
                  type="button"
                  aria-pressed={active}
                  onClick={() => setSelectedServiceId(svc.id)}
                  className={`flex h-full w-full min-w-0 cursor-pointer flex-col justify-between gap-2.5 rounded-2xl border p-3 text-start transition-all sm:p-3.5 ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]/55 shadow-[var(--shadow-sm)] ring-1 ring-[var(--brand-primary)]/20"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--brand-primary)]/40"
                  }`}
                >
                  <div className="flex w-full items-start justify-between gap-2">
                    <div className="flex h-11 w-14 shrink-0 items-center justify-center overflow-hidden rounded-xl border border-[var(--border-subtle)]/70 bg-white p-1 shadow-2xs dark:bg-slate-800">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={svc.imageUrl}
                        alt={svc.title[locale]}
                        className="size-full object-contain"
                      />
                    </div>
                    <span
                      className={`flex size-5 shrink-0 items-center justify-center rounded-full border-2 transition-colors ${
                        active
                          ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                          : "border-[var(--border-strong)] bg-[var(--bg-surface)]"
                      }`}
                    >
                      {active ? <Check className="size-3" /> : null}
                    </span>
                  </div>

                  <div className="min-w-0 space-y-1">
                    <p className="line-clamp-2 text-xs font-extrabold leading-snug text-[var(--text-primary)] sm:text-sm">
                      {svc.title[locale]}
                    </p>
                    <span className="inline-block rounded-full bg-[var(--brand-soft)] px-2 py-0.5 text-[10px] font-extrabold text-[var(--brand-soft-text)] sm:text-[11px]">
                      {isAr
                        ? `من ${svc.fromPriceEgp} ج.م`
                        : `from ${svc.fromPriceEgp} EGP`}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          {serviceOptions.length > 0 ? <Button
            type="button"
            disabled={!selectedServiceId}
            onClick={() => setStep(3)}
            className="h-12 w-full rounded-2xl text-base font-bold shadow-[var(--shadow-sm)]"
          >
            <span>{isAr ? "متابعة" : "Continue"}</span>
            <ForwardArrow className="size-4" />
          </Button> : null}
        </div>
      ) : null}

      {/* STEP 3: DATE, TIME & MECHANIC */}
      {step === 3 ? (
        <div className="space-y-5">
          <h1 className="text-2xl font-extrabold">
            {isAr ? "اختر التاريخ والوقت" : "Choose date & time"}
          </h1>

          <div className="space-y-2.5">
            <p className="flex items-center gap-2 text-xs font-bold uppercase text-[var(--text-muted)]">
              <Calendar className="size-4 text-[var(--brand-primary)]" />
              <span>{isAr ? "التاريخ" : "Date"}</span>
            </p>
            <div className="grid grid-cols-3 gap-2">
              {upcomingDays.map((day) => {
                const active = day.iso === selectedDateIso;
                return (
                  <button
                    key={day.iso}
                    type="button"
                    onClick={() => setSelectedDateIso(day.iso)}
                    className={`rounded-2xl border p-3 text-center text-xs font-bold transition-colors ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-primary)] text-white"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--brand-primary)]"
                    }`}
                  >
                    {isAr ? day.labelAr : day.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2.5">
            <p className="flex items-center gap-2 text-xs font-bold uppercase text-[var(--text-muted)]">
              <Clock className="size-4 text-[var(--brand-primary)]" />
              <span>{isAr ? "الموعد المتاح" : "Time slot"}</span>
            </p>
            <div className="grid grid-cols-3 gap-2" dir="ltr">
              {TIME_SLOTS.map((slot) => {
                const active = slot === selectedTimeSlot;
                return (
                  <button
                    key={slot}
                    type="button"
                    aria-pressed={active}
                    disabled={apiMode && (!availabilityCurrent || availabilityCurrent.error || availabilityCurrent.unavailable.includes(slot))}
                    onClick={() => setSelectedTimeSlot(slot)}
                    className={`rounded-2xl border py-2.5 text-xs font-bold transition-colors disabled:cursor-not-allowed disabled:line-through disabled:opacity-50 ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)] text-[var(--brand-soft-text)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    {slot}
                  </button>
                );
              })}
            </div>
          </div>

          {apiMode ? (
            <div className="space-y-2 text-sm">
              <p>{selectedService?.subtitle[locale]}</p>
              {!availabilityCurrent && <p role="status">{isAr ? "جاري التحقق من المواعيد…" : "Checking time slots…"}</p>}
              {availabilityCurrent?.error && <p role="alert">{isAr ? "تعذر تحميل المواعيد. ارجع وأعد المحاولة." : "Could not check availability. Go back and try again."}</p>}
              {availabilityCurrent && !availabilityCurrent.error && TIME_SLOTS.every((slot) => availabilityCurrent.unavailable.includes(slot)) &&
                <p role="status">{isAr ? "مفيش مواعيد في اليوم ده. اختر يوم تاني." : "No slots are available on this date. Choose another date."}</p>}
            </div>
          ) : (
          <div className="space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="flex items-center gap-2 text-xs font-bold uppercase text-[var(--text-muted)]">
                <Wrench className="size-4 text-[var(--brand-primary)]" />
                <span>{isAr ? "الميكانيكي المختار" : "Preferred mechanic"}</span>
              </p>
              <button
                type="button"
                onClick={() => void handleUseBookingGps()}
                disabled={locatingBookingGps}
                className="inline-flex cursor-pointer items-center gap-1 rounded-full bg-[var(--brand-soft)] px-2.5 py-1 text-[11px] font-bold text-[var(--brand-soft-text)]"
              >
                {locatingBookingGps ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Crosshair className="size-3" />
                )}
                <span>{isAr ? "ترتيب حسب موقعي" : "Auto-Match Nearest"}</span>
              </button>
            </div>
            <div className="grid gap-2 sm:grid-cols-2">
              {mechanics.map((m, idx) => {
                const active = m.id === selectedMechanicId;
                return (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => setSelectedMechanicId(m.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-start transition-colors ${
                      active
                        ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                    }`}
                  >
                    <div className="flex size-9 shrink-0 items-center justify-center rounded-full bg-[var(--bg-surface-muted)]">
                      <User className="size-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <p className="truncate text-sm font-bold">
                          {m.name[locale]}
                        </p>
                        {idx === 0 ? (
                          <span className="inline-flex shrink-0 items-center gap-0.5 rounded-full bg-emerald-500/15 px-1.5 py-0.5 text-[10px] font-extrabold text-emerald-700 dark:text-emerald-300">
                            <Sparkles className="size-2.5" />
                            <span>{isAr ? "الأقرب" : "Nearest"}</span>
                          </span>
                        ) : null}
                      </div>
                      <p className="text-xs text-[var(--text-muted)]">
                        {formatDistanceLabel(m.distanceKm, locale)} · {m.rating}★
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>
          )}

          <Button
            type="button"
            disabled={apiMode && (!availabilityCurrent || availabilityCurrent.error || availabilityCurrent.unavailable.includes(selectedTimeSlot))}
            onClick={() => setStep(4)}
            className="h-12 w-full rounded-2xl text-base font-bold"
          >
            <span>{isAr ? "متابعة" : "Continue"}</span>
            <ForwardArrow className="size-4" />
          </Button>
        </div>
      ) : null}

      {/* STEP 4: SERVICE LOCATION */}
      {step === 4 ? (
        <div className="space-y-5">
          <h1 className="text-2xl font-extrabold">
            {isAr ? "موقع تقديم الخدمة" : "Service location"}
          </h1>

          <div className="grid grid-cols-2 gap-3">
            {[
              {
                id: "my_location" as const,
                title: isAr ? "في موقعي" : "At my location",
                desc: isAr ? "سيارة خدمة متنقلة" : "Mobile mechanic comes to you",
              },
              {
                id: "workshop" as const,
                title: isAr ? "في الورشة" : "At the workshop",
                desc: isAr ? "تسليم السيارة بالمركز" : "Drop off at workshop bay",
              },
            ].map((opt) => {
              const active = locationType === opt.id;
              return (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setLocationType(opt.id)}
                  className={`rounded-3xl border p-4 text-start transition-colors ${
                    active
                      ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                      : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
                  }`}
                >
                  <MapPin className="mb-2 size-5 text-[var(--brand-primary)]" />
                  <p className="text-sm font-extrabold">{opt.title}</p>
                  <p className="text-xs text-[var(--text-muted)]">{opt.desc}</p>
                </button>
              );
            })}
          </div>

          {apiMode && locationType === "workshop" ? (
            <p className="text-sm">{selectedService?.subtitle[locale]}</p>
          ) : (
            <>
          {addresses.length > 0 ? (
            <div className="flex flex-wrap gap-2">
              {addresses.map((addr) => (
                <button
                  key={addr.id}
                  type="button"
                  onClick={() =>
                    setAddressText(`${addr.addressLine}, ${addr.city}`)
                  }
                  className="rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-1.5 text-xs font-bold hover:border-[var(--brand-primary)]"
                >
                  {addr.label}: {addr.city}
                </button>
              ))}
            </div>
          ) : null}

          <div className="relative space-y-2">
            <div className="flex items-center justify-between gap-2">
              <label htmlFor="booking-address" className="text-xs font-bold text-[var(--text-secondary)]">
                {isAr ? "العنوان التفصيلي" : "Address"}
              </label>
              <button
                type="button"
                onClick={() => void handleUseBookingGps()}
                disabled={locatingBookingGps}
                className="inline-flex cursor-pointer items-center gap-1 text-xs font-bold text-[var(--brand-primary)] hover:underline"
              >
                {locatingBookingGps ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Crosshair className="size-3" />
                )}
                <span>{isAr ? "تحديد موقعي بالـ GPS" : "Pin my GPS location"}</span>
              </button>
            </div>
            <Input
              id="booking-address"
              autoComplete="street-address"
              value={addressText}
              onFocus={() => setShowAddrSuggestions(true)}
              onBlur={() =>
                setTimeout(() => setShowAddrSuggestions(false), 180)
              }
              onChange={(e) => {
                setAddressText(e.target.value);
                setShowAddrSuggestions(true);
              }}
              placeholder={
                isAr ? "اكتب العنوان بالتفصيل" : "Street, building, landmark"
              }
              required
            />
            {showAddrSuggestions && addressSuggestions.length > 0 ? (
              <div className="overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-lg">
                {addressSuggestions.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onMouseDown={(e) => {
                      e.preventDefault();
                      void handleSelectAddressSuggestion(item);
                    }}
                    className="flex w-full cursor-pointer items-start gap-2.5 border-b border-[var(--border-subtle)] px-3.5 py-2.5 text-start last:border-b-0 hover:bg-[var(--bg-surface-subtle)]"
                  >
                    <MapPin className="mt-0.5 size-4 shrink-0 text-[var(--brand-primary)]" />
                    <div className="min-w-0">
                      <p className="truncate text-xs font-extrabold">
                        {item.title}
                      </p>
                      <p className="truncate text-[11px] text-[var(--text-muted)]">
                        {item.subtitle}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            ) : null}
          </div>

          <div className="space-y-2">
            <label className="text-xs font-bold text-[var(--text-secondary)]">
              {isAr ? "ملاحظات للميكانيكي (اختياري)" : "Instructions (optional)"}
            </label>
            <Input
              value={locationNotes}
              onChange={(e) => setLocationNotes(e.target.value)}
              placeholder={
                isAr ? "مثال: بجوار البوابة الرئيسية" : "e.g. Gate code or landmark"
              }
            />
          </div>

            </>
          )}

          <Button
            type="button"
            disabled={!(apiMode && locationType === "workshop") && !addressText.trim()}
            onClick={() => setStep(5)}
            className="h-12 w-full rounded-2xl text-base font-bold"
          >
            <span>{isAr ? "متابعة" : "Continue"}</span>
            <ForwardArrow className="size-4" />
          </Button>
        </div>
      ) : null}

      {/* STEP 5: PAYMENT METHOD */}
      {step === 5 ? (
        <div className="space-y-5">
          <h1 className="text-2xl font-extrabold">
            {isAr ? "طريقة الدفع" : "Payment method"}
          </h1>

          <div className="grid gap-3">
            <button
              type="button"
              onClick={() => setPaymentMethod("cash")}
              className={`flex items-center justify-between rounded-3xl border p-4 text-start ${
                paymentMethod === "cash"
                  ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              }`}
            >
              <div className="flex items-center gap-3">
                <Banknote className="size-5 text-[var(--brand-primary)]" />
                <div>
                  <p className="text-sm font-extrabold">
                    {isAr ? "الدفع نقداً (Cash)" : "Cash"}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]">
                    {isAr
                      ? "ادفع بعد انتهاء الخدمة مباشرة"
                      : "Pay directly once work completes"}
                  </p>
                </div>
              </div>
              {paymentMethod === "cash" ? (
                <CheckCircle2 className="size-5 text-[var(--brand-primary)]" />
              ) : null}
            </button>

            {!apiMode && (
            <button
              type="button"
              onClick={() => setPaymentMethod("card")}
              className={`flex items-center justify-between rounded-3xl border p-4 text-start ${
                paymentMethod === "card"
                  ? "border-[var(--brand-primary)] bg-[var(--brand-soft)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)]"
              }`}
            >
              <div className="flex items-center gap-3">
                <CreditCard className="size-5 text-[var(--brand-primary)]" />
                <div>
                  <p className="text-sm font-extrabold">
                    {isAr
                      ? "بطاقة بنكية (تجريبي)"
                      : "Credit / debit card (Demo)"}
                  </p>
                  <p className="text-xs text-[var(--text-muted)]" dir="ltr">
                    {cards.length > 0
                      ? `•••• ${selectedCardLast4}`
                      : "No real charge — prototype demo"}
                  </p>
                </div>
              </div>
              {paymentMethod === "card" ? (
                <CheckCircle2 className="size-5 text-[var(--brand-primary)]" />
              ) : null}
            </button>
            )}
          </div>

          {!apiMode && (
          <button
            type="button"
            onClick={() => setAddCardOpen(true)}
            className="text-xs font-bold text-[var(--brand-primary)] hover:underline"
          >
            {isAr ? "+ إضافة بطاقة جديدة (تجريبية)" : "+ Add a card (Demo)"}
          </button>
          )}

          {/* Itemized Estimate */}
          <div className="space-y-2 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-4 text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {selectedService?.title[locale]}
              </span>
              <span className="font-bold">{basePrice} EGP</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "رسوم الخدمة" : "Service fee"}
              </span>
              <span className="font-bold">{serviceFee} EGP</span>
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-2 text-base font-extrabold">
              <span>{isAr ? "الإجمالي التقديري" : "Estimated total"}</span>
              <span className="text-[var(--brand-primary)]">{totalEgp} EGP</span>
            </div>
          </div>

          <Button
            type="button"
            onClick={() => setStep(6)}
            className="h-12 w-full rounded-2xl text-base font-bold"
          >
            <span>{isAr ? "مراجعة الحجز" : "Review booking"}</span>
            <ForwardArrow className="size-4" />
          </Button>
        </div>
      ) : null}

      {/* STEP 6: REVIEW BOOKING & CONFIRM */}
      {step === 6 ? (
        <div className="space-y-5">
          <h1 className="text-2xl font-extrabold">
            {isAr ? "مراجعة وتأكيد الحجز" : "Review booking"}
          </h1>

          <div className="space-y-3 rounded-3xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-5 shadow-[var(--shadow-xs)] text-sm">
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "المركبة" : "Vehicle"}
              </span>
              <span className="font-bold">
                {selectedVehicle?.makeModel} {selectedVehicle?.year}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "الخدمة" : "Service"}
              </span>
              <span className="font-bold">
                {selectedService?.title[locale]}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "الميكانيكي" : "Mechanic"}
              </span>
              <span className="font-bold">
                {apiMode ? selectedService?.subtitle[locale] : selectedMechanic?.name[locale]}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "الموعد" : "Date & Time"}
              </span>
              <span className="font-bold" dir="ltr">
                {selectedDateIso} · {selectedTimeSlot}
              </span>
            </div>
            <div className="flex justify-between gap-4">
              <span className="shrink-0 text-[var(--text-muted)]">
                {isAr ? "الموقع" : "Location"}
              </span>
              <span className="text-end font-bold">{apiMode && locationType === "workshop" ? selectedService?.subtitle[locale] : addressText}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[var(--text-muted)]">
                {isAr ? "الدفع" : "Payment"}
              </span>
              <span className="font-bold">
                {paymentMethod === "cash"
                  ? isAr
                    ? "نقداً"
                    : "Cash"
                  : `Card •••• ${selectedCardLast4}`}
              </span>
            </div>
            <div className="flex justify-between border-t border-[var(--border-subtle)] pt-3 text-base font-extrabold">
              <span>{isAr ? "الإجمالي" : "Estimated total"}</span>
              <span className="text-[var(--brand-primary)]">{totalEgp} EGP</span>
            </div>
          </div>

          <Button
            type="button"
            disabled={submitting}
            onClick={() => void handleConfirmBooking()}
            className="h-12 w-full rounded-2xl text-base font-bold shadow-[var(--shadow-md)]"
          >
            {submitting
              ? isAr
                ? "جاري التأكيد..."
                : "Confirming..."
              : isAr
                ? "تأكيد الحجز الآن"
                : "Confirm booking"}
          </Button>
        </div>
      ) : null}

      {/* ADD VEHICLE DIALOG (Matches Dashboard-9) */}
      <Dialog open={addVehicleOpen} onOpenChange={setAddVehicleOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "إضافة مركبة جديدة" : "Add a vehicle"}
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? "أدخل بيانات سيارتك لحفظها في حسابك"
                : "Save your vehicle details for faster bookings"}
            </DialogDescription>
          </DialogHeader>
          <div className="overflow-hidden rounded-2xl bg-white p-2">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/images/vehicles/corolla-sedan.png"
              alt="New vehicle"
              className="h-28 w-full object-contain"
            />
          </div>
          <form
            onSubmit={(e) => void handleSaveQuickVehicle(e)}
            className="space-y-3"
          >
            <Input
              value={carMake}
              onChange={(e) => setCarMake(e.target.value)}
              placeholder={isAr ? "ماركة السيارة (Toyota)" : "Car Brand (e.g. Toyota)"}
              required
            />
            <Input
              value={carModel}
              onChange={(e) => setCarModel(e.target.value)}
              placeholder={isAr ? "الموديل (Corolla)" : "Car Model (e.g. Corolla)"}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                type="number"
                value={carYear}
                onChange={(e) => setCarYear(e.target.value)}
                placeholder="2020"
                required
              />
              <Input
                value={carPlate}
                onChange={(e) => setCarPlate(e.target.value)}
                placeholder={isAr ? "رقم اللوحة" : "License Plate"}
                dir="ltr"
              />
            </div>
            <Button type="submit" className="h-12 w-full rounded-2xl font-bold">
              {isAr ? "حفظ المركبة" : "Save vehicle"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>

      {/* ADD CARD DIALOG (Demo Card Payment) */}
      <Dialog open={addCardOpen} onOpenChange={setAddCardOpen}>
        <DialogContent className="rounded-3xl">
          <DialogHeader>
            <DialogTitle>
              {isAr ? "إضافة بطاقة دفع (تجريبية)" : "Add a card (Demo)"}
            </DialogTitle>
            <DialogDescription>
              {isAr
                ? "نموذج تجريبي — لا يتم خصم أي مبالغ حقيقية."
                : "Prototype demonstration. No real payment charge is made."}
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={(e) => void handleSaveDemoCard(e)} className="space-y-3">
            <Input
              value={cardHolder}
              onChange={(e) => setCardHolder(e.target.value)}
              placeholder={isAr ? "اسم حامل البطاقة" : "Cardholder name"}
              required
            />
            <Input
              value={cardNum}
              onChange={(e) => setCardNum(e.target.value)}
              placeholder="4242 •••• •••• 4242"
              dir="ltr"
              required
            />
            <Input
              value={cardExp}
              onChange={(e) => setCardExp(e.target.value)}
              placeholder="MM/YY"
              dir="ltr"
              required
            />
            <Button type="submit" className="h-12 w-full rounded-2xl font-bold">
              {isAr ? "حفظ البطاقة" : "Save card"}
            </Button>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
