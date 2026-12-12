import { isValidLocale } from "@/i18n/config";
import type {
  DemoSession,
  DemoStoreSchema,
  DriverPreferences,
  Locale,
  ProviderApplication,
  ProviderProfile,
  ProviderService,
  ServiceLifecycleStatus,
  ServiceModerationRecord,
  ServiceModerationStatus,
  ServiceRevision,
  VehicleRecord,
  VehicleScanSummary,
} from "@/types/veyro";
import { createInitialDemoStore, DEMO_SCHEMA_VERSION } from "./seed";

const DB_STORAGE_KEY = "veyro:demo-db:v2";
const SESSION_STORAGE_KEY = "veyro:demo-session:v2";
const LOCALE_STORAGE_KEY = "veyro:locale";

export const SESSION_COOKIE_NAME = "veyro_demo_session";
export const LOCALE_COOKIE_NAME = "veyro_locale";

let memoryStoreFallback: DemoStoreSchema | null = null;
let memorySessionFallback: DemoSession | null = null;

function isBrowser(): boolean {
  return typeof window !== "undefined";
}

function normalizeVehicle(raw: VehicleRecord): VehicleRecord {
  if (raw.make && raw.model) {
    return {
      ...raw,
      makeModel: raw.makeModel || `${raw.make} ${raw.model}`.trim(),
    };
  }
  const parts = (raw.makeModel || "Vehicle").trim().split(/\s+/);
  const make = raw.make || parts[0] || "Vehicle";
  const model = raw.model || parts.slice(1).join(" ") || make;
  return {
    ...raw,
    make,
    model,
    makeModel: raw.makeModel || `${make} ${model}`.trim(),
  };
}

function normalizeScan(raw: VehicleScanSummary): VehicleScanSummary {
  const sourceType = raw.sourceType ?? "simulator";
  const isSimulated =
    typeof raw.isSimulated === "boolean"
      ? raw.isSimulated
      : sourceType === "simulator" || sourceType === "ble_simulated";
  return {
    ...raw,
    sourceType,
    isSimulated,
  };
}

function normalizeProviderProfile(
  raw: ProviderProfile,
  seedProfilesById: Map<string, ProviderProfile>,
): ProviderProfile {
  const seedProfile = seedProfilesById.get(raw.id);
  if (!seedProfile) {
    return {
      ...raw,
      suspended: raw.suspended ?? false,
    };
  }
  return {
    ...raw,
    suspended: raw.suspended ?? seedProfile.suspended ?? false,
    contactPhone: raw.contactPhone ?? seedProfile.contactPhone,
    whatsappNumber: raw.whatsappNumber ?? seedProfile.whatsappNumber,
    mapRegion: raw.mapRegion ?? seedProfile.mapRegion,
    coordinates: raw.coordinates ?? seedProfile.coordinates,
    primaryCategoryId: raw.primaryCategoryId ?? seedProfile.primaryCategoryId,
    bio: raw.bio ?? seedProfile.bio,
  };
}

function normalizeProviderApplication(
  raw: ProviderApplication,
  seedAppsById: Map<string, ProviderApplication>,
): ProviderApplication {
  const seedApp = seedAppsById.get(raw.id);
  if (!seedApp) return raw;
  return {
    ...raw,
    primaryCategoryId: raw.primaryCategoryId ?? seedApp.primaryCategoryId,
    applicantName: raw.applicantName ?? seedApp.applicantName,
  };
}

function normalizeLifecycleStatus(
  status: ServiceLifecycleStatus | "paused",
): ServiceLifecycleStatus {
  if (status === "paused") {
    return "unpublished";
  }
  return status;
}

function normalizeModerationStatus(
  status: ServiceModerationStatus | "paused" | undefined,
): ServiceModerationStatus | undefined {
  if (!status) return undefined;
  if (status === "paused") return "unpublished";
  return status;
}

function normalizeService(
  raw: ProviderService,
  seedServicesById: Map<string, ProviderService>,
  hasDraftDelta1c: boolean,
): ProviderService {
  const seedService = seedServicesById.get(raw.id);
  const normalizedStatus = normalizeLifecycleStatus(
    raw.status as ServiceLifecycleStatus | "paused",
  );
  let approvedRevisionId = raw.approvedRevisionId;
  if (approvedRevisionId === undefined) {
    if (seedService?.approvedRevisionId) {
      approvedRevisionId = seedService.approvedRevisionId;
    } else if (normalizedStatus === "published") {
      approvedRevisionId = raw.currentRevisionId;
    }
  }

  let currentRevisionId = raw.currentRevisionId;
  if (
    raw.id === "svc_delta_1" &&
    currentRevisionId === "rev_delta_1b" &&
    !hasDraftDelta1c
  ) {
    currentRevisionId = "rev_delta_1c";
  }

  return {
    ...raw,
    status: normalizedStatus,
    currentRevisionId,
    approvedRevisionId,
    governorate: raw.governorate ?? seedService?.governorate,
    addressSummary: raw.addressSummary ?? seedService?.addressSummary,
    contactPhone: raw.contactPhone ?? seedService?.contactPhone,
    whatsappNumber: raw.whatsappNumber ?? seedService?.whatsappNumber,
    imageUrl: raw.imageUrl ?? seedService?.imageUrl,
    pricingNote: raw.pricingNote ?? seedService?.pricingNote,
    moderationNote: raw.moderationNote ?? seedService?.moderationNote,
    lastSubmittedAt: raw.lastSubmittedAt ?? seedService?.lastSubmittedAt,
    lastReviewedAt: raw.lastReviewedAt ?? seedService?.lastReviewedAt,
  };
}

function normalizeServiceRevision(
  raw: ServiceRevision,
  seedRevisionsById: Map<string, ServiceRevision>,
  servicesById: Map<string, ProviderService>,
  profilesById: Map<string, ProviderProfile>,
): ServiceRevision {
  const seedRev = seedRevisionsById.get(raw.id);
  const service = servicesById.get(raw.serviceId);
  const profile = profilesById.get(raw.providerProfileId);

  const fallbackModerationStatus: ServiceModerationStatus | undefined =
    normalizeModerationStatus(
      (raw.moderationStatus as ServiceModerationStatus | "paused" | undefined) ??
        seedRev?.moderationStatus,
    ) ??
    (service?.approvedRevisionId === raw.id
      ? "approved"
      : service?.status === "pending_review" && service.currentRevisionId === raw.id
        ? "pending_review"
        : service?.status === "changes_requested" &&
            service.currentRevisionId === raw.id
          ? "changes_requested"
          : service?.status === "suspended"
            ? "suspended"
            : service?.status === "unpublished"
              ? "unpublished"
              : "draft");

  return {
    ...raw,
    descriptionSnapshot:
      raw.descriptionSnapshot ??
      seedRev?.descriptionSnapshot ??
      service?.description,
    categoryIdSnapshot:
      raw.categoryIdSnapshot ??
      seedRev?.categoryIdSnapshot ??
      service?.categoryId,
    estimatedMinutesSnapshot:
      raw.estimatedMinutesSnapshot ??
      seedRev?.estimatedMinutesSnapshot ??
      service?.estimatedMinutes,
    governorateSnapshot:
      raw.governorateSnapshot ??
      seedRev?.governorateSnapshot ??
      service?.governorate ??
      profile?.governorate,
    addressSnapshot:
      raw.addressSnapshot ??
      seedRev?.addressSnapshot ??
      service?.addressSummary ??
      profile?.addressSummary,
    contactPhoneSnapshot:
      raw.contactPhoneSnapshot ??
      seedRev?.contactPhoneSnapshot ??
      service?.contactPhone ??
      profile?.contactPhone,
    whatsappNumberSnapshot:
      raw.whatsappNumberSnapshot ??
      seedRev?.whatsappNumberSnapshot ??
      service?.whatsappNumber ??
      profile?.whatsappNumber,
    imageUrlSnapshot:
      raw.imageUrlSnapshot ?? seedRev?.imageUrlSnapshot ?? service?.imageUrl,
    pricingNoteSnapshot:
      raw.pricingNoteSnapshot ??
      seedRev?.pricingNoteSnapshot ??
      service?.pricingNote,
    moderationStatus: fallbackModerationStatus,
    reviewerNote: raw.reviewerNote ?? seedRev?.reviewerNote,
    submittedAt: raw.submittedAt ?? seedRev?.submittedAt,
    reviewedAt: raw.reviewedAt ?? seedRev?.reviewedAt,
    reviewedByUserId: raw.reviewedByUserId ?? seedRev?.reviewedByUserId,
  };
}

function normalizeServiceModeration(
  raw: ServiceModerationRecord,
): ServiceModerationRecord {
  const rawStatus = raw.status as ServiceModerationRecord["status"] | "paused";
  return {
    ...raw,
    status: rawStatus === "paused" ? "unpublished" : rawStatus,
  };
}

function appendMissingById<T extends { id: string }>(
  existing: T[],
  seeded: T[],
): T[] {
  const existingIds = new Set(existing.map((item) => item.id));
  const missing = seeded.filter((item) => !existingIds.has(item.id));
  return missing.length > 0 ? [...existing, ...missing] : existing;
}

function normalizeStore(candidate: DemoStoreSchema): DemoStoreSchema {
  const seed = createInitialDemoStore();
  const normalizedVehicles = candidate.vehicles.map(normalizeVehicle);
  const normalizedScans = candidate.scans.map(normalizeScan);
  const activeVehicleByUser: Record<string, string | null> = {
    ...seed.activeVehicleByUser,
    ...(candidate.activeVehicleByUser ?? {}),
  };
  const driverPreferences: Record<string, DriverPreferences> = {
    ...seed.driverPreferences,
    ...(candidate.driverPreferences ?? {}),
  };

  const seedProfilesById = new Map(
    seed.providerProfiles.map((profile) => [profile.id, profile]),
  );
  const backfilledProfiles = candidate.providerProfiles.map((profile) =>
    normalizeProviderProfile(profile, seedProfilesById),
  );
  const providerProfiles = appendMissingById(
    backfilledProfiles,
    seed.providerProfiles,
  );

  const seedAppsById = new Map(
    seed.providerApplications.map((app) => [app.id, app]),
  );
  const backfilledApps = candidate.providerApplications.map((app) =>
    normalizeProviderApplication(app, seedAppsById),
  );
  const providerApplications = appendMissingById(
    backfilledApps,
    seed.providerApplications,
  );

  const hasDraftDelta1c = candidate.serviceRevisions.some(
    (rev) => rev.id === "rev_delta_1c",
  );
  const seedServicesById = new Map(
    seed.services.map((service) => [service.id, service]),
  );
  const backfilledServices = candidate.services.map((service) =>
    normalizeService(service, seedServicesById, hasDraftDelta1c),
  );
  const services = appendMissingById(backfilledServices, seed.services);

  const profilesById = new Map(providerProfiles.map((p) => [p.id, p]));
  const servicesById = new Map(services.map((s) => [s.id, s]));
  const seedRevisionsById = new Map(
    seed.serviceRevisions.map((rev) => [rev.id, rev]),
  );
  const mergedRevisions = appendMissingById(
    candidate.serviceRevisions,
    seed.serviceRevisions,
  );
  const serviceRevisions = mergedRevisions.map((rev) =>
    normalizeServiceRevision(rev, seedRevisionsById, servicesById, profilesById),
  );

  const rawModerations = Array.isArray(candidate.serviceModerations)
    ? candidate.serviceModerations.map(normalizeServiceModeration)
    : seed.serviceModerations;
  const serviceModerations = appendMissingById(
    rawModerations,
    seed.serviceModerations,
  );

  const maintenanceRecords = Array.isArray(candidate.maintenanceRecords)
    ? candidate.maintenanceRecords
    : seed.maintenanceRecords;
  const maintenanceReminders = Array.isArray(candidate.maintenanceReminders)
    ? candidate.maintenanceReminders
    : seed.maintenanceReminders;
  const dtcKnowledge = Array.isArray(candidate.dtcKnowledge)
    ? appendMissingById(candidate.dtcKnowledge, seed.dtcKnowledge)
    : seed.dtcKnowledge;
  const mechanics = Array.isArray(candidate.mechanics)
    ? appendMissingById(candidate.mechanics, seed.mechanics ?? [])
    : (seed.mechanics ?? []);
  const servicePackages = Array.isArray(candidate.servicePackages)
    ? appendMissingById(candidate.servicePackages, seed.servicePackages ?? [])
    : (seed.servicePackages ?? []);
  const consumerBookings = Array.isArray(candidate.consumerBookings)
    ? candidate.consumerBookings
    : (seed.consumerBookings ?? []);
  const savedAddresses = Array.isArray(candidate.savedAddresses)
    ? candidate.savedAddresses
    : (seed.savedAddresses ?? []);
  const savedCards = Array.isArray(candidate.savedCards)
    ? candidate.savedCards
    : (seed.savedCards ?? []);
  const notifications = Array.isArray(candidate.notifications)
    ? candidate.notifications
    : (seed.notifications ?? []);
  const chatThreads = Array.isArray(candidate.chatThreads)
    ? candidate.chatThreads
    : (seed.chatThreads ?? []);

  const platformSettings = {
    ...seed.platformSettings,
    ...candidate.platformSettings,
    directoryPageSize:
      candidate.platformSettings.directoryPageSize ??
      seed.platformSettings.directoryPageSize ??
      8,
    directoryShowContactButtons:
      candidate.platformSettings.directoryShowContactButtons ??
      seed.platformSettings.directoryShowContactButtons ??
      true,
  };

  return {
    ...candidate,
    schemaVersion: DEMO_SCHEMA_VERSION,
    vehicles: normalizedVehicles,
    scans: normalizedScans,
    activeVehicleByUser,
    driverPreferences,
    providerProfiles,
    providerApplications,
    services,
    serviceRevisions,
    serviceModerations,
    dtcKnowledge,
    mechanics,
    servicePackages,
    consumerBookings,
    expenses: Array.isArray(candidate.expenses) ? candidate.expenses : [],
    expenseCategories: Array.isArray(candidate.expenseCategories) ? candidate.expenseCategories : [],
    savedAddresses,
    savedCards,
    notifications,
    chatThreads,
    maintenanceRecords,
    maintenanceReminders,
    platformSettings,
  };
}

function isCompatibleStore(candidate: unknown): candidate is DemoStoreSchema {
  if (!candidate || typeof candidate !== "object") return false;
  const record = candidate as Partial<DemoStoreSchema>;
  return (
    typeof record.schemaVersion === "number" &&
    record.schemaVersion >= 2 &&
    record.schemaVersion <= DEMO_SCHEMA_VERSION &&
    Array.isArray(record.users) &&
    Array.isArray(record.vehicles) &&
    Array.isArray(record.scans) &&
    Array.isArray(record.providerProfiles) &&
    Array.isArray(record.providerApplications) &&
    Array.isArray(record.categories) &&
    Array.isArray(record.services) &&
    Array.isArray(record.serviceRevisions) &&
    Array.isArray(record.bookings) &&
    Boolean(record.platformSettings) &&
    Array.isArray(record.auditEvents)
  );
}

function setCookie(name: string, value: string, maxAgeSeconds: number): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAgeSeconds}; SameSite=Lax`;
}

function clearCookie(name: string): void {
  if (typeof document === "undefined") return;
  document.cookie = `${name}=; path=/; max-age=0; SameSite=Lax`;
}

function readCookie(name: string): string | null {
  if (typeof document === "undefined") return null;
  const prefix = `${name}=`;
  const parts = document.cookie.split(";");
  for (const part of parts) {
    const trimmed = part.trim();
    if (trimmed.startsWith(prefix)) {
      return decodeURIComponent(trimmed.slice(prefix.length));
    }
  }
  return null;
}

export function readDemoStore(): DemoStoreSchema {
  if (!isBrowser()) {
    if (!memoryStoreFallback) {
      memoryStoreFallback = createInitialDemoStore();
    }
    return memoryStoreFallback;
  }

  try {
    const raw = window.localStorage.getItem(DB_STORAGE_KEY);
    if (raw) {
      const parsed: unknown = JSON.parse(raw);
      if (isCompatibleStore(parsed)) {
        return normalizeStore(parsed);
      }
    }
  } catch {
    // Recover safely to seeded store if localStorage JSON is corrupted.
  }

  const seeded = createInitialDemoStore();
  writeDemoStore(seeded);
  return seeded;
}

export function writeDemoStore(store: DemoStoreSchema): void {
  const next: DemoStoreSchema = {
    ...store,
    schemaVersion: DEMO_SCHEMA_VERSION,
    updatedAt: new Date().toISOString(),
  };

  if (!isBrowser()) {
    memoryStoreFallback = next;
    return;
  }

  try {
    window.localStorage.setItem(DB_STORAGE_KEY, JSON.stringify(next));
  } catch {
    memoryStoreFallback = next;
  }
}

export function resetDemoStore(): DemoStoreSchema {
  const fresh = createInitialDemoStore();
  writeDemoStore(fresh);
  return fresh;
}

export function readDemoSession(): DemoSession | null {
  if (!isBrowser()) {
    return memorySessionFallback;
  }

  try {
    const raw = window.localStorage.getItem(SESSION_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<DemoSession>;
      if (parsed.userId && parsed.role) {
        return {
          userId: parsed.userId,
          role: parsed.role,
          issuedAt: parsed.issuedAt ?? new Date().toISOString(),
        };
      }
    }
  } catch {
    // Fall through to cookie check.
  }

  const cookieUserId = readCookie(SESSION_COOKIE_NAME);
  if (cookieUserId) {
    const store = readDemoStore();
    const user = store.users.find((item) => item.id === cookieUserId && item.active);
    if (user) {
      const restored: DemoSession = {
        userId: user.id,
        role: user.role,
        issuedAt: new Date().toISOString(),
      };
      writeDemoSession(restored);
      return restored;
    }
  }

  return null;
}

export function writeDemoSession(session: DemoSession): void {
  if (!isBrowser()) {
    memorySessionFallback = session;
    return;
  }

  try {
    window.localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(session));
  } catch {
    memorySessionFallback = session;
  }
  // Cookie stores only non-secret demo userId so middleware can handle SSR deep-link redirects.
  setCookie(SESSION_COOKIE_NAME, session.userId, 60 * 60 * 24 * 7);
}

export function clearDemoSession(): void {
  if (!isBrowser()) {
    memorySessionFallback = null;
    return;
  }

  try {
    window.localStorage.removeItem(SESSION_STORAGE_KEY);
  } catch {
    // Ignore storage restriction errors.
  }
  clearCookie(SESSION_COOKIE_NAME);
}

export function persistLocalePreference(locale: Locale): void {
  if (!isBrowser()) return;
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch {
    // Ignore storage restriction errors.
  }
  setCookie(LOCALE_COOKIE_NAME, locale, 60 * 60 * 24 * 365);
}

export function readPersistedLocale(): Locale | null {
  if (!isBrowser()) return null;
  try {
    const stored = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (stored && isValidLocale(stored)) return stored;
  } catch {
    // Ignore storage restriction errors.
  }
  const cookieLocale = readCookie(LOCALE_COOKIE_NAME);
  return cookieLocale && isValidLocale(cookieLocale) ? cookieLocale : null;
}
