import { buildDiagnosticCode } from "@/lib/diagnostics/catalog";
import type {
  AskAssistantInput,
  AssistantChatResponse,
  AssistantStatusPayload,
  AuditEvent,
  AuditEventMetadata,
  DemoSession,
  DemoStoreSchema,
  DemoUser,
  DiagnosticCode,
  DiagnosticKnowledgeEntry,
  DiagnosticKnowledgeReviewStatus,
  DistanceUnit,
  DriverPreferences,
  Locale,
  LocalizedText,
  MaintenanceRecord,
  MaintenanceReminder,
  ObdProtocolPreference,
  OnboardingStatus,
  PlatformSettings,
  ProviderApplication,
  ProviderBookingRow,
  ProviderProfile,
  ProviderService,
  ScanSourceType,
  ServiceCategory,
  ServiceModerationRecord,
  ServiceModerationStatus,
  ServiceRevision,
  SimulatorScenarioId,
  StatusTone,
  VehicleRecord,
  VehicleScanSummary,
  VehicleWithLatestScan,
  VeyroRole,
  WorkshopMapRegion,
} from "@/types/veyro";
import {
  type ApiAuthCapabilities,
  type ApiAuthMeResponse,
  fetchAuthCapabilities,
  fetchCurrentAuthMe,
  loginWithPasswordApi,
  logoutApiSession,
  mapApiUserToDemoUser,
  registerProviderOnboardingApi,
  registerPublicAccountApi,
  updateCurrentProfileApi,
  veyroHttpRequest,
} from "./http-client";
import { assertDemoModeForFeature, isApiMode } from "./repository-mode";
import {
  assertActorPermission,
  assertCanManageUserStatus,
  assertCanModerateServiceDecision,
  assertCanUpdatePrivilegedRole,
  assertProviderCanSubmitModeration,
  assertResourceOwnership,
  assertServiceTransitionAllowed,
  canTransitionOnboardingStatus,
  DataLayerError,
  type ServiceModerationDecision,
} from "./rules";
import {
  clearDemoSession,
  persistLocalePreference,
  readDemoSession,
  readDemoStore,
  resetDemoStore,
  writeDemoSession,
  writeDemoStore,
} from "./store";

export interface AuthenticatedContext {
  session: DemoSession;
  user: DemoUser;
  onboardingStatus?: OnboardingStatus;
}

export interface AuthSessionStatusResult {
  context: AuthenticatedContext | null;
  status: "authenticated" | "unauthenticated" | "session_expired" | "suspended";
  error?: DataLayerError;
}

export interface DriverWorkspaceData {
  ownerUser: DemoUser;
  activeVehicleId: string | null;
  vehicles: VehicleWithLatestScan[];
  scanHistory: VehicleScanSummary[];
  platformSettings: PlatformSettings;
  preferences: DriverPreferences;
}

export interface DriverVehicleDetailData {
  ownerUser: DemoUser;
  vehicle: VehicleWithLatestScan;
  scans: VehicleScanSummary[];
  isActive: boolean;
  preferences: DriverPreferences;
}

export interface VehicleInput {
  nickname?: string;
  make: string;
  model: string;
  year: number;
  trim?: string;
  plateNumber?: string;
  vinMasked?: string;
  mileageKm: number;
  fuelType: LocalizedText;
  obdPaired: boolean;
  setAsActive?: boolean;
}

export interface DriverPreferencesInput {
  preferredLocale: Locale;
  distanceUnit: DistanceUnit;
  scanRemindersEnabled: boolean;
  maintenanceAlertsEnabled: boolean;
  preferredObdProtocol: ObdProtocolPreference;
}

export interface SaveDiagnosticScanInput {
  vehicleId: string;
  sourceType: ScanSourceType;
  isSimulated: boolean;
  adapterName: string;
  clientRequestId: string;
  scenarioId?: SimulatorScenarioId;
  rpm?: number;
  batteryVoltage?: string;
  coolantTempC?: number;
  codes: Array<{
    code: string;
    severity?: "info" | "warning" | "critical";
    description?: string;
  }>;
  statusOverride?: StatusTone;
  statusLabelOverride?: LocalizedText;
  recommendationOverride?: LocalizedText;
}

export interface DriverScanDetailData {
  ownerUser: DemoUser;
  scan: VehicleScanSummary;
  vehicle: VehicleRecord | null;
  isVehicleActive: boolean;
  preferences: DriverPreferences;
  allowAiDiagnosticHandoff?: boolean;
}

export interface DriverMaintenanceWorkspaceData {
  ownerUser: DemoUser;
  vehicles: VehicleRecord[];
  selectedVehicleId: string | null;
  records: MaintenanceRecord[];
  reminders: MaintenanceReminder[];
  preferences: DriverPreferences;
}

export interface MaintenanceRecordInput {
  vehicleId: string;
  title: string;
  serviceDateIso: string;
  mileageKm: number;
  costEgp?: number;
  workshopName?: string;
  notes?: string;
}

export interface MaintenanceReminderInput {
  vehicleId: string;
  title: string;
  triggerType: "mileage" | "date";
  targetMileageKm?: number;
  dueDateIso?: string;
  notes?: string;
}

export interface EligibleReportRow {
  scan: VehicleScanSummary;
  vehicle: VehicleRecord | null;
}

export interface DriverEligibleReportsData {
  ownerUser: DemoUser;
  reports: EligibleReportRow[];
  preferences: DriverPreferences;
}

export interface ScanReportExportPayload {
  reportVersion: string;
  exportedAt: string;
  vehicle: {
    id: string;
    makeModel: string;
    make: string;
    model: string;
    year: number;
    trim?: string;
    plateNumber?: string;
    vinMasked?: string;
    mileageKm: number;
    fuelType: LocalizedText;
  } | null;
  scan: {
    id: string;
    createdAtIso: string;
    scannedAt: LocalizedText;
    status: StatusTone;
    statusLabel: LocalizedText;
    sourceType: ScanSourceType;
    isSimulated: boolean;
    adapterName: string;
    dtcCount: number;
    rpm?: number;
    batteryVoltage: string;
    coolantTempC: number;
    recommendation: LocalizedText;
  };
  findings: DiagnosticCode[];
  disclaimer: LocalizedText;
}

export interface PublicServiceFilters {
  query?: string;
  categoryId?: string;
  governorate?: string;
}

export interface PublicServiceListing {
  id: string;
  service: ProviderService;
  titleSnapshot: LocalizedText;
  descriptionSnapshot: LocalizedText;
  priceEgpSnapshot: number;
  estimatedMinutesSnapshot: number;
  categoryIdSnapshot: string;
  governorateSnapshot: LocalizedText;
  addressSnapshot: LocalizedText;
  contactPhoneSnapshot?: string;
  whatsappNumberSnapshot?: string;
  imageUrlSnapshot?: string;
  pricingNoteSnapshot?: LocalizedText;
  approvedRevision: ServiceRevision | null;
  providerProfile: ProviderProfile;
  category: ServiceCategory | null;
  directoryShowContactButtons?: boolean;
}

export interface PublicServicesDirectoryData {
  services: PublicServiceListing[];
  categories: ServiceCategory[];
  governorates: LocalizedText[];
  totalPublishedCount: number;
  directoryPageSize?: number;
  directoryShowContactButtons?: boolean;
  maintenanceMode?: boolean;
}

export interface ProviderServiceSummaryCounts {
  total: number;
  published: number;
  pendingReview: number;
  changesRequested: number;
  draft: number;
  suspendedOrUnpublished: number;
}

export interface ProviderWorkspaceData {
  ownerUser: DemoUser;
  profile: ProviderProfile;
  application: ProviderApplication;
  categories: ServiceCategory[];
  services: ProviderService[];
  revisions: ServiceRevision[];
  serviceModerations: ServiceModerationRecord[];
  bookings: ProviderBookingRow[];
  summaryCounts: ProviderServiceSummaryCounts;
  recentReviewActivity: AuditEvent[];
}

export interface ProviderServiceDetailData {
  ownerUser: DemoUser;
  profile: ProviderProfile;
  application: ProviderApplication;
  categories: ServiceCategory[];
  service: ProviderService;
  revisions: ServiceRevision[];
  currentRevision: ServiceRevision | null;
  approvedRevision: ServiceRevision | null;
  moderations: ServiceModerationRecord[];
}

export interface ServiceModerationQueueItem {
  moderation: ServiceModerationRecord;
  service: ProviderService | null;
  revision: ServiceRevision | null;
  providerProfile: ProviderProfile | null;
  owner: DemoUser | undefined;
  category: ServiceCategory | null;
}

export interface AdminOverviewCounts {
  pendingApplications: number;
  approvedApplications: number;
  rejectedApplications: number;
  pendingServiceSubmissions: number;
  publishedServices: number;
  returnedOrDraftServices: number;
  suspendedServices: number;
  activeProviders: number;
  suspendedProviders: number;
  activeUsers: number;
  suspendedUsers: number;
  activeCategories: number;
  inactiveCategories: number;
  activeKnowledgeEntries: number;
  needsUpdateKnowledgeEntries: number;
}

export interface AdminProviderDirectoryItem {
  profile: ProviderProfile;
  application: ProviderApplication | null;
  owner: DemoUser | undefined;
  totalServicesCount: number;
  publishedServicesCount: number;
  pendingSubmissionsCount: number;
}

export interface AdminProviderDetailData {
  actor: DemoUser;
  profile: ProviderProfile;
  application: ProviderApplication | null;
  owner: DemoUser | undefined;
  services: ProviderService[];
  revisions: ServiceRevision[];
  moderations: ServiceModerationRecord[];
  categories: ServiceCategory[];
  relatedAuditEvents: AuditEvent[];
}

export interface AdminApplicationDetailData {
  actor: DemoUser;
  application: ProviderApplication;
  profile: ProviderProfile;
  owner: DemoUser | undefined;
  primaryCategory: ServiceCategory | null;
  relatedAuditEvents: AuditEvent[];
}

export interface AdminServiceModerationDetailData {
  actor: DemoUser;
  service: ProviderService;
  providerProfile: ProviderProfile | null;
  owner: DemoUser | undefined;
  category: ServiceCategory | null;
  approvedRevision: ServiceRevision | null;
  currentRevision: ServiceRevision | null;
  revisions: ServiceRevision[];
  moderations: ServiceModerationRecord[];
  activeModeration: ServiceModerationRecord | null;
  relatedAuditEvents: AuditEvent[];
  directoryShowContactButtons: boolean;
}

export interface AdminUserDirectoryItem {
  user: DemoUser;
  providerProfile: ProviderProfile | null;
  lastAuditAt?: string;
}

export interface AdminUserDetailData {
  actor: DemoUser;
  user: DemoUser;
  providerProfile: ProviderProfile | null;
  providerApplication: ProviderApplication | null;
  activeOwnersCount: number;
  relatedAuditEvents: AuditEvent[];
}

export interface AdminCategoryImpact {
  category: ServiceCategory;
  totalServicesCount: number;
  publishedServicesCount: number;
  affectedServices: Array<{
    id: string;
    title: LocalizedText;
    status: ProviderService["status"];
  }>;
}

export interface CategoryMutationInput {
  slug: string;
  nameEn: string;
  nameAr: string;
  descriptionEn: string;
  descriptionAr: string;
  active?: boolean;
}

export interface DtcKnowledgeMutationInput {
  code: string;
  systemEn: string;
  systemAr: string;
  descriptionEn: string;
  descriptionAr: string;
  defaultSeverity: "info" | "warning" | "critical";
  sampleExplanationEn: string;
  sampleExplanationAr: string;
  reviewStatus: DiagnosticKnowledgeReviewStatus;
  active: boolean;
  reviewerNote?: string;
}

export interface AdminSettingsWorkspaceData {
  actor: DemoUser;
  platformSettings: PlatformSettings;
  canEditOwnerSettings: boolean;
}

export interface OperationalSettingsPatch {
  directoryPageSize: number;
  directoryShowContactButtons: boolean;
}

export interface AdminWorkspaceData {
  actor: DemoUser;
  applications: Array<{
    application: ProviderApplication;
    profile: ProviderProfile;
    owner: DemoUser | undefined;
  }>;
  providers: AdminProviderDirectoryItem[];
  services: ProviderService[];
  serviceRevisions: ServiceRevision[];
  serviceModerations: ServiceModerationRecord[];
  categories: ServiceCategory[];
  users: DemoUser[];
  dtcKnowledge: DiagnosticKnowledgeEntry[];
  platformSettings: PlatformSettings;
  auditEvents: AuditEvent[];
  totalScansCount: number;
  totalServicesCount: number;
  overviewCounts: AdminOverviewCounts;
}

export interface OwnerGovernanceData {
  actor: DemoUser;
  users: DemoUser[];
  platformSettings: PlatformSettings;
  auditEvents: AuditEvent[];
}

export interface ProviderOnboardingInput {
  contactName: string;
  applicantName?: string;
  workshopNameEn: string;
  workshopNameAr: string;
  primaryCategoryId?: string;
  governorateEn: string;
  governorateAr: string;
  mapRegion?: WorkshopMapRegion;
  addressSummary: string;
  addressSummaryAr?: string;
  baysCount: number;
  contactExt?: string;
  contactPhone?: string;
  whatsappNumber?: string;
  commercialRegRef: string;
  diagnosticCapabilities: string;
  diagnosticCapabilitiesAr?: string;
  bioEn?: string;
  bioAr?: string;
  submitImmediately: boolean;
}

export interface ProviderProfileUpdateInput {
  workshopNameEn: string;
  workshopNameAr: string;
  primaryCategoryId?: string;
  applicantName?: string;
  governorateEn: string;
  governorateAr: string;
  mapRegion?: WorkshopMapRegion;
  addressSummary: string;
  addressSummaryAr?: string;
  baysCount: number;
  contactExt: string;
  contactPhone?: string;
  whatsappNumber?: string;
  commercialRegRef: string;
  diagnosticCapabilities: string;
  diagnosticCapabilitiesAr?: string;
  bioEn?: string;
  bioAr?: string;
}

export interface SaveProviderServiceInput {
  serviceId?: string;
  categoryId: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceEgp: number;
  estimatedMinutes: number;
  governorateEn?: string;
  governorateAr?: string;
  addressSummaryEn?: string;
  addressSummaryAr?: string;
  contactPhone?: string;
  whatsappNumber?: string;
  imageUrl?: string;
  pricingNoteEn?: string;
  pricingNoteAr?: string;
  changeNoteEn?: string;
  changeNoteAr?: string;
}

export interface SubmitProviderServiceInput extends SaveProviderServiceInput {
  clientRequestId: string;
}

export interface ResubmitProviderServiceInput {
  categoryId?: string;
  titleEn?: string;
  titleAr?: string;
  descriptionEn?: string;
  descriptionAr?: string;
  priceEgp?: number;
  estimatedMinutes?: number;
  governorateEn?: string;
  governorateAr?: string;
  addressSummaryEn?: string;
  addressSummaryAr?: string;
  contactPhone?: string;
  whatsappNumber?: string;
  imageUrl?: string;
  pricingNoteEn?: string;
  pricingNoteAr?: string;
  changeNoteEn?: string;
  changeNoteAr?: string;
  clientRequestId: string;
}

export interface CreateServiceInput {
  categoryId: string;
  titleEn: string;
  titleAr: string;
  descriptionEn: string;
  descriptionAr: string;
  priceEgp: number;
  estimatedMinutes: number;
  publish: boolean;
}

const ASYNC_DELAY_MS = 35;

async function withAsyncBoundary<T>(work: () => T): Promise<T> {
  assertDemoModeForFeature("VEYRO repository");
  await new Promise((resolve) => setTimeout(resolve, ASYNC_DELAY_MS));
  return work();
}

function makeId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 7);
  return `${prefix}_${Date.now().toString(36)}_${rand}`;
}

function appendAudit(
  store: DemoStoreSchema,
  actor: DemoUser,
  action: string,
  targetType: AuditEvent["targetType"],
  targetId: string,
  summary: LocalizedText,
  metadata?: AuditEventMetadata,
): void {
  const event: AuditEvent = {
    id: makeId("aud"),
    actorUserId: actor.id,
    actorRole: actor.role,
    action,
    targetType,
    targetId,
    summary,
    metadata,
    createdAt: new Date().toISOString(),
  };
  store.auditEvents = [event, ...store.auditEvents].slice(0, 120);
}

function resolveActorFromSession(store: DemoStoreSchema): DemoUser | null {
  const session = readDemoSession();
  if (!session) return null;
  const user = store.users.find((u) => u.id === session.userId && u.active) ?? null;
  if (!user) return null;
  // Always reflect canonical role stored in user record.
  if (user.role !== session.role) {
    writeDemoSession({ ...session, role: user.role });
  }
  return user;
}

function mapApiMeToContext(payload: ApiAuthMeResponse): AuthenticatedContext {
  return {
    session: {
      userId: payload.user.id,
      role: payload.user.role,
      issuedAt: payload.session.expiresAt,
    },
    user: mapApiUserToDemoUser(payload.user),
    onboardingStatus:
      payload.providerProfile?.onboardingStatus ?? payload.user.onboardingStatus,
  };
}

export const authService = {
  async listDemoUsers(): Promise<DemoUser[]> {
    if (isApiMode()) {
      return [];
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      return store.users.filter((u) => u.active);
    });
  },

  async getAuthCapabilities(): Promise<ApiAuthCapabilities> {
    if (isApiMode()) {
      return fetchAuthCapabilities();
    }
    return {
      registrationRoles: ["driver", "provider"],
      disallowedRegistrationRoles: ["admin", "owner"],
      passwordRecovery: {
        available: true,
        channel: "none",
        reason: {
          en: "Simulated demo verification mode (OTP 123456).",
          ar: "وضع العرض التجريبي (رمز التحقق 123456).",
        },
      },
      sessionPolicy: {
        accessTokenTtlSeconds: 900,
        refreshSessionTtlDays: 7,
        cookieNames: {
          access: "veyro_demo_session",
          refresh: "veyro_demo_session",
        },
      },
    };
  },

  async getCurrentAuthState(): Promise<AuthSessionStatusResult> {
    if (isApiMode()) {
      try {
        const payload = await fetchCurrentAuthMe();
        return {
          context: mapApiMeToContext(payload),
          status: "authenticated",
        };
      } catch (err) {
        if (err instanceof DataLayerError) {
          if (err.apiError === "ACCOUNT_SUSPENDED") {
            return { context: null, status: "suspended", error: err };
          }
          if (
            err.apiError === "SESSION_EXPIRED" ||
            err.apiError === "SESSION_REVOKED"
          ) {
            return { context: null, status: "session_expired", error: err };
          }
          if (err.code === "UNAUTHORIZED") {
            return { context: null, status: "unauthenticated", error: err };
          }
          throw err;
        }
        throw err;
      }
    }

    const context = await this.getCurrentAuth();
    return {
      context,
      status: context ? "authenticated" : "unauthenticated",
    };
  },

  async getCurrentAuth(): Promise<AuthenticatedContext | null> {
    if (isApiMode()) {
      const result = await this.getCurrentAuthState();
      return result.context;
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const session = readDemoSession();
      if (!session) return null;
      const user = store.users.find((u) => u.id === session.userId && u.active);
      if (!user) {
        clearDemoSession();
        return null;
      }
      const syncedSession: DemoSession = {
        ...session,
        role: user.role,
      };
      if (session.role !== user.role) {
        writeDemoSession(syncedSession);
      }
      return { session: syncedSession, user };
    });
  },

  async signInWithCredentials(input: {
    identifier: string;
    password: string;
    portal?: "consumer" | "admin";
  }): Promise<AuthenticatedContext> {
    if (isApiMode()) {
      const response = await loginWithPasswordApi(input);
      return {
        session: {
          userId: response.user.id,
          role: response.user.role,
          issuedAt: response.session.expiresAt,
        },
        user: mapApiUserToDemoUser(response.user),
        onboardingStatus: response.user.onboardingStatus,
      };
    }

    const q = input.identifier.trim().toLowerCase();
    const users = await this.listDemoUsers();
    const candidates =
      input.portal === "admin"
        ? users.filter((u) => u.role === "admin" || u.role === "owner")
        : users.filter((u) => u.role === "driver");
    const match =
      candidates.find(
        (u) =>
          u.handle.toLowerCase().includes(q) ||
          u.displayName.en.toLowerCase().includes(q) ||
          (q.includes("salma") && u.id === "usr_drv_salma") ||
          (q.includes("tarek") && u.role === "owner") ||
          (q.includes("owner") && u.role === "owner"),
      ) ?? candidates[0];

    if (!match) {
      throw new DataLayerError("UNAUTHORIZED", {
        en: "No matching demo account found.",
        ar: "تعذر العثور على حساب تجريبي مطابق.",
      });
    }
    return this.signInAsDemoUser(match.id);
  },

  async registerPublicAccount(input: {
    fullName: string;
    email: string;
    phone?: string;
    password: string;
    role?: "driver" | "provider";
    acceptedTerms?: boolean;
  }): Promise<AuthenticatedContext> {
    if (isApiMode()) {
      const response = await registerPublicAccountApi(input);
      return {
        session: {
          userId: response.user.id,
          role: response.user.role,
          issuedAt: response.session.expiresAt,
        },
        user: mapApiUserToDemoUser(response.user),
        onboardingStatus: response.user.onboardingStatus,
      };
    }
    throw new DataLayerError("VALIDATION", {
      en: "Use consumerAuthExtras.registerAccount in demo mode.",
      ar: "استخدم التسجيل التجريبي في وضع العرض.",
    });
  },

  async updateCurrentAccountProfile(input: {
    displayNameEn?: string;
    displayNameAr?: string;
    governorateEn?: string;
    governorateAr?: string;
    phone?: string;
    preferredLocale?: "en" | "ar";
    distanceUnit?: DistanceUnit;
    preferredObdProtocol?: ObdProtocolPreference;
  }): Promise<AuthenticatedContext> {
    if (!isApiMode()) {
      throw new DataLayerError("VALIDATION", {
        en: "Demo profile updates use consumerAccountService.",
        ar: "يتم تحديث الملف التجريبي عبر الخدمة المحلية.",
      });
    }
    const payload = await updateCurrentProfileApi(input);
    return mapApiMeToContext(payload);
  },

  async registerProviderOnboardingWithCredentials(
    input: ProviderOnboardingInput & { email: string; password: string },
  ): Promise<AuthenticatedContext> {
    if (isApiMode()) {
      const response = await registerProviderOnboardingApi({
        applicantName: input.applicantName ?? input.contactName,
        email: input.email,
        password: input.password,
        contactPhone: input.contactPhone,
        whatsappNumber: input.whatsappNumber,
        workshopNameEn: input.workshopNameEn,
        workshopNameAr: input.workshopNameAr,
        primaryCategoryId: input.primaryCategoryId,
        governorateEn: input.governorateEn,
        governorateAr: input.governorateAr,
        mapRegion: input.mapRegion,
        addressSummary: input.addressSummary,
        addressSummaryAr: input.addressSummaryAr,
        baysCount: input.baysCount,
        contactExt: input.contactExt,
        commercialRegRef: input.commercialRegRef,
        diagnosticCapabilities: input.diagnosticCapabilities,
        diagnosticCapabilitiesAr: input.diagnosticCapabilitiesAr,
        submitImmediately: input.submitImmediately,
      });
      return {
        session: {
          userId: response.user.id,
          role: response.user.role,
          issuedAt: response.session.expiresAt,
        },
        user: mapApiUserToDemoUser(response.user),
        onboardingStatus: response.user.onboardingStatus,
      };
    }
    return this.startProviderOnboarding(input);
  },

  async signInAsDemoUser(userId: string): Promise<AuthenticatedContext> {
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const candidate = store.users.find((u) => u.id === userId);
      if (!candidate) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Selected demo account could not be found.",
          ar: "تعذر العثور على الحساب التجريبي المحدد.",
        });
      }
      if (!candidate.active) {
        throw new DataLayerError("FORBIDDEN", {
          en: "This demo account is currently suspended.",
          ar: "هذا الحساب التجريبي موقوف حالياً.",
        });
      }
      const user = candidate;
      const session: DemoSession = {
        userId: user.id,
        role: user.role,
        issuedAt: new Date().toISOString(),
      };
      writeDemoSession(session);
      appendAudit(store, user, "auth.demo_sign_in", "auth", user.id, {
        en: `Signed in as ${user.displayName.en} (${user.role})`,
        ar: `تسجيل الدخول باسم ${user.displayName.ar} (${user.role})`,
      });
      writeDemoStore(store);
      return { session, user };
    });
  },

  async startProviderOnboarding(
    input: ProviderOnboardingInput,
  ): Promise<AuthenticatedContext> {
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const applicantDisplay = assertNonEmptyText(
        input.applicantName ?? input.contactName,
        "Contact name",
        "اسم المسؤول",
      );
      const workshopNameEn = assertNonEmptyText(
        input.workshopNameEn,
        "Workshop name (English)",
        "اسم المركز (بالإنجليزية)",
      );
      const workshopNameAr = assertNonEmptyText(
        input.workshopNameAr,
        "Workshop name (Arabic)",
        "اسم المركز (بالعربية)",
      );
      const governorateEn = assertNonEmptyText(
        input.governorateEn,
        "Governorate (English)",
        "المحافظة (بالإنجليزية)",
      );
      const governorateAr = assertNonEmptyText(
        input.governorateAr,
        "Governorate (Arabic)",
        "المحافظة (بالعربية)",
      );
      const addressEn = assertNonEmptyText(
        input.addressSummary,
        "Workshop address",
        "عنوان المركز",
      );
      const addressAr = (input.addressSummaryAr ?? addressEn).trim() || addressEn;
      const baysCount = assertNonNegativeNumber(
        input.baysCount,
        "Service bays count",
        "عدد مسارات الصيانة",
      );
      if (!Number.isInteger(baysCount) || baysCount < 1 || baysCount > 40) {
        throw new DataLayerError("VALIDATION", {
          en: "Service bays count must be a whole number between 1 and 40.",
          ar: "يجب أن يكون عدد مسارات الصيانة رقماً صحيحاً بين ١ و ٤٠.",
        });
      }
      const commercialRegRef = assertNonEmptyText(
        input.commercialRegRef,
        "Commercial registration reference",
        "الرقم المرجعي للسجل التجاري",
      ).toUpperCase();
      const capEn = assertNonEmptyText(
        input.diagnosticCapabilities,
        "Diagnostic capabilities",
        "إمكانات التشخيص",
      );
      const capAr = (input.diagnosticCapabilitiesAr ?? capEn).trim() || capEn;

      if (input.primaryCategoryId) {
        assertValidCategory(store, input.primaryCategoryId, true);
      }

      const now = new Date().toISOString();
      const userId = makeId("usr_prv");
      const profileId = makeId("prv_prof");
      const appId = makeId("prv_app");
      const status: OnboardingStatus = input.submitImmediately
        ? "submitted"
        : "draft";

      const initials =
        applicantDisplay
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part[0]?.toUpperCase() ?? "")
          .join("") || "PR";

      const newUser: DemoUser = {
        id: userId,
        role: "provider",
        displayName: { en: applicantDisplay, ar: applicantDisplay },
        handle: `@${userId.slice(-5)}.provider`,
        avatarInitials: initials,
        governorate: { en: governorateEn, ar: governorateAr },
        providerProfileId: profileId,
        summaryHint: {
          en: `${workshopNameEn} (${status})`,
          ar: `${workshopNameAr} (${status})`,
        },
        active: true,
      };

      const trimmedPhone = input.contactPhone?.trim() || undefined;
      const trimmedWhatsapp = input.whatsappNumber?.trim() || undefined;

      const newProfile: ProviderProfile = {
        id: profileId,
        ownerUserId: userId,
        workshopName: {
          en: workshopNameEn,
          ar: workshopNameAr,
        },
        governorate: { en: governorateEn, ar: governorateAr },
        addressSummary: {
          en: addressEn,
          ar: addressAr,
        },
        baysCount,
        contactExt:
          input.contactExt?.trim() ||
          `EXT-${Math.floor(3000 + Math.random() * 6000)}`,
        contactPhone: trimmedPhone,
        whatsappNumber: trimmedWhatsapp,
        mapRegion: input.mapRegion,
        primaryCategoryId: input.primaryCategoryId,
        bio:
          input.bioEn?.trim() || input.bioAr?.trim()
            ? {
                en: (input.bioEn ?? input.bioAr ?? "").trim(),
                ar: (input.bioAr ?? input.bioEn ?? "").trim(),
              }
            : undefined,
        onboardingStatus: status,
        suspended: false,
        updatedAt: now,
      };

      const newApplication: ProviderApplication = {
        id: appId,
        providerProfileId: profileId,
        ownerUserId: userId,
        commercialRegRef,
        diagnosticCapabilities: {
          en: capEn,
          ar: capAr,
        },
        primaryCategoryId: input.primaryCategoryId,
        applicantName: applicantDisplay,
        status,
        submittedAt: now,
        updatedAt: now,
      };

      store.users = [...store.users, newUser];
      store.providerProfiles = [...store.providerProfiles, newProfile];
      store.providerApplications = [...store.providerApplications, newApplication];

      appendAudit(
        store,
        newUser,
        "provider.onboarding_created",
        "provider_application",
        appId,
        {
          en: `Created provider onboarding (${status}) for ${newProfile.workshopName.en}`,
          ar: `إنشاء ملف انضمام مقدم خدمة (${status}) لمركز ${newProfile.workshopName.ar}`,
        },
      );

      writeDemoStore(store);

      const session: DemoSession = {
        userId: newUser.id,
        role: "provider",
        issuedAt: now,
      };
      writeDemoSession(session);
      return { session, user: newUser };
    });
  },

  async signOut(): Promise<void> {
    if (isApiMode()) {
      await logoutApiSession();
      return;
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      if (actor) {
        appendAudit(store, actor, "auth.sign_out", "auth", actor.id, {
          en: `Signed out ${actor.displayName.en}`,
          ar: `تسجيل خروج ${actor.displayName.ar}`,
        });
        writeDemoStore(store);
      }
      clearDemoSession();
    });
  },
};

function resolveDriverPreferences(
  store: DemoStoreSchema,
  actor: DemoUser,
): DriverPreferences {
  return (
    store.driverPreferences[actor.id] ?? {
      userId: actor.id,
      preferredLocale: "en",
      distanceUnit: "km",
      scanRemindersEnabled: true,
      maintenanceAlertsEnabled: true,
      preferredObdProtocol: "auto_ble",
      updatedAt: store.updatedAt,
    }
  );
}

function attachLatestScan(
  vehicle: VehicleRecord,
  ownedScans: VehicleScanSummary[],
): VehicleWithLatestScan {
  const vehicleScans = ownedScans.filter((scan) => scan.vehicleId === vehicle.id);
  return {
    ...vehicle,
    latestScan: vehicleScans[0] ?? null,
    scanCount: vehicleScans.length,
  };
}

function deriveStatusFromCodes(
  codes: DiagnosticCode[],
  isSimulated: boolean,
): {
  status: StatusTone;
  statusLabel: LocalizedText;
  recommendation: LocalizedText;
} {
  if (codes.length === 0) {
    return {
      status: "healthy",
      statusLabel: isSimulated
        ? { en: "Healthy (Simulated)", ar: "سليم (محاكاة)" }
        : { en: "No Fault Codes", ar: "لا توجد أعطال" },
      recommendation: {
        en: "Sample summary: 0 diagnostic trouble codes reported in this snapshot.",
        ar: "ملخص تجريبي: لم يتم رصد أكواد أعطال في هذا الفحص.",
      },
    };
  }

  const hasCritical = codes.some((c) => c.severity === "critical");
  if (hasCritical) {
    return {
      status: "critical",
      statusLabel: isSimulated
        ? { en: "Service Urgent (Simulated)", ar: "صيانة عاجلة (محاكاة)" }
        : { en: "Service Urgent", ar: "صيانة عاجلة" },
      recommendation: {
        en: "Sample summary: Critical fault code present. Avoid prolonged driving and consult a certified technician.",
        ar: "ملخص تجريبي: يوجد كود عطل حرج. يُنصح بتجنب القيادة الطويلة ومراجعة فني معتمد.",
      },
    };
  }

  return {
    status: "warning",
    statusLabel: isSimulated
      ? { en: "Attention Needed (Simulated)", ar: "يحتاج انتباه (محاكاة)" }
      : { en: "Attention Needed", ar: "يحتاج انتباه" },
    recommendation: {
      en: "Sample summary: Fault code(s) recorded. Review sample explanations or open Ask AI before visiting a workshop.",
      ar: "ملخص تجريبي: تم رصد أكواد أعطال. راجع التوضيحات التجريبية أو افتح المساعد الذكي قبل زيارة المركز.",
    },
  };
}

function requireOwnedVehicle(
  store: DemoStoreSchema,
  actor: DemoUser,
  vehicleId: string,
): VehicleRecord {
  const vehicle = store.vehicles.find((v) => v.id === vehicleId);
  if (!vehicle) {
    throw new DataLayerError("NOT_FOUND", {
      en: "Vehicle not found.",
      ar: "المركبة غير موجودة.",
    });
  }
  assertResourceOwnership(actor, vehicle.ownerUserId);
  return vehicle;
}

function resolveSelectedVehicleId(
  store: DemoStoreSchema,
  actor: DemoUser,
  ownedVehicles: VehicleRecord[],
  explicitVehicleId?: string,
): string | null {
  if (explicitVehicleId !== undefined) {
    return requireOwnedVehicle(store, actor, explicitVehicleId).id;
  }
  const storedActiveId = store.activeVehicleByUser[actor.id] ?? null;
  return storedActiveId && ownedVehicles.some((v) => v.id === storedActiveId)
    ? storedActiveId
    : (ownedVehicles[0]?.id ?? null);
}

function assertNonEmptyText(
  value: string | undefined,
  labelEn: string,
  labelAr: string,
): string {
  const trimmed = value?.trim() ?? "";
  if (!trimmed) {
    throw new DataLayerError("VALIDATION", {
      en: `${labelEn} is required.`,
      ar: `${labelAr} مطلوب.`,
    });
  }
  return trimmed;
}

function assertNonNegativeNumber(
  value: number | undefined,
  labelEn: string,
  labelAr: string,
): number {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    throw new DataLayerError("VALIDATION", {
      en: `${labelEn} must be a valid non-negative number.`,
      ar: `يجب أن يكون ${labelAr} رقماً صالحاً غير سالب.`,
    });
  }
  return value;
}

function validateReminderTrigger(
  triggerType: "mileage" | "date",
  targetMileageKm: number | undefined,
  dueDateIso: string | undefined,
): { targetMileageKm?: number; dueDateIso?: string } {
  if (triggerType === "mileage") {
    return {
      targetMileageKm: assertNonNegativeNumber(
        targetMileageKm,
        "Target mileage (km)",
        "المسافة المستهدفة (كم)",
      ),
      dueDateIso: undefined,
    };
  }
  return {
    targetMileageKm: undefined,
    dueDateIso: assertNonEmptyText(dueDateIso, "Due date", "تاريخ الاستحقاق"),
  };
}

function assertValidCategory(
  store: DemoStoreSchema,
  categoryId: string,
  requireActive: boolean,
): ServiceCategory {
  const category = store.categories.find((c) => c.id === categoryId);
  if (!category) {
    throw new DataLayerError("VALIDATION", {
      en: "Selected service category does not exist.",
      ar: "التصنيف المحدد غير موجود.",
    });
  }
  if (requireActive && !category.active) {
    throw new DataLayerError("VALIDATION", {
      en: "Selected service category is currently inactive.",
      ar: "التصنيف المحدد غير مفعّل حالياً.",
    });
  }
  return category;
}

function validateServiceImageUrl(imageUrl: string | undefined): string | undefined {
  const trimmed = imageUrl?.trim();
  if (!trimmed) return undefined;
  const isLocalServiceSvg = /^\/images\/services\/[a-zA-Z0-9_-]+\.svg$/.test(trimmed);
  const isHttps = /^https:\/\/.+/i.test(trimmed);
  const isSafeDataImage = /^data:image\/(png|jpeg|jpg|webp|svg\+xml);base64,[A-Za-z0-9+/=]+$/i.test(
    trimmed,
  );
  if (!isLocalServiceSvg && !isHttps && !isSafeDataImage) {
    throw new DataLayerError("VALIDATION", {
      en: "Service image must be a local preset SVG, an HTTPS image URL, or a valid encoded image.",
      ar: "يجب أن تكون صورة الخدمة أحد قوالب الورشة المحلية أو رابط HTTPS صالح أو صورة مرمزة صالحة.",
    });
  }
  if (trimmed.length > 512_000) {
    throw new DataLayerError("VALIDATION", {
      en: "Service image payload exceeds maximum allowed size.",
      ar: "حجم صورة الخدمة يتجاوز الحد الأقصى المسموح.",
    });
  }
  return trimmed;
}

function normalizeOptionalLocalized(
  en: string | undefined,
  ar: string | undefined,
): LocalizedText | undefined {
  const enTrim = en?.trim() ?? "";
  const arTrim = ar?.trim() ?? "";
  if (!enTrim && !arTrim) return undefined;
  return {
    en: enTrim || arTrim,
    ar: arTrim || enTrim,
  };
}

function normalizeReviewerNoteInput(
  note: string | LocalizedText | undefined,
): LocalizedText | undefined {
  if (!note) return undefined;
  if (typeof note === "string") {
    const trimmed = note.trim();
    return trimmed ? { en: trimmed, ar: trimmed } : undefined;
  }
  return normalizeOptionalLocalized(note.en, note.ar);
}

function buildPublicServiceListing(
  store: DemoStoreSchema,
  service: ProviderService,
): PublicServiceListing | null {
  if (service.status !== "published") return null;
  const providerProfile = store.providerProfiles.find(
    (p) => p.id === service.providerProfileId,
  );
  if (
    !providerProfile ||
    providerProfile.onboardingStatus !== "approved" ||
    providerProfile.suspended
  ) {
    return null;
  }

  const ownerUser = store.users.find(
    (u) => u.id === providerProfile.ownerUserId,
  );
  if (!ownerUser || !ownerUser.active) {
    return null;
  }

  if (!service.approvedRevisionId) {
    return null;
  }
  const approvedRevision =
    store.serviceRevisions.find((r) => r.id === service.approvedRevisionId) ??
    null;
  if (!approvedRevision) {
    return null;
  }

  const titleSnapshot = approvedRevision.titleSnapshot;
  const descriptionSnapshot =
    approvedRevision.descriptionSnapshot ?? service.description;
  const priceEgpSnapshot = approvedRevision.priceEgpSnapshot;
  const estimatedMinutesSnapshot =
    approvedRevision.estimatedMinutesSnapshot ?? service.estimatedMinutes;
  const categoryIdSnapshot =
    approvedRevision.categoryIdSnapshot ?? service.categoryId;
  const governorateSnapshot =
    approvedRevision.governorateSnapshot ??
    service.governorate ??
    providerProfile.governorate;
  const addressSnapshot =
    approvedRevision.addressSnapshot ??
    service.addressSummary ??
    providerProfile.addressSummary;
  const contactPhoneSnapshot =
    approvedRevision.contactPhoneSnapshot ??
    service.contactPhone ??
    providerProfile.contactPhone;
  const whatsappNumberSnapshot =
    approvedRevision.whatsappNumberSnapshot ??
    service.whatsappNumber ??
    providerProfile.whatsappNumber;
  const imageUrlSnapshot = approvedRevision.imageUrlSnapshot ?? service.imageUrl;
  const pricingNoteSnapshot =
    approvedRevision.pricingNoteSnapshot ?? service.pricingNote;

  const category =
    store.categories.find((c) => c.id === categoryIdSnapshot) ?? null;
  if (!category || !category.active) {
    return null;
  }

  // Expose a sanitized view of the service matching the approved public snapshot.
  const publicSafeService: ProviderService = {
    ...service,
    categoryId: categoryIdSnapshot,
    title: titleSnapshot,
    description: descriptionSnapshot,
    priceEgp: priceEgpSnapshot,
    estimatedMinutes: estimatedMinutesSnapshot,
    governorate: governorateSnapshot,
    addressSummary: addressSnapshot,
    contactPhone: contactPhoneSnapshot,
    whatsappNumber: whatsappNumberSnapshot,
    imageUrl: imageUrlSnapshot,
    pricingNote: pricingNoteSnapshot,
  };

  return {
    id: service.id,
    service: publicSafeService,
    titleSnapshot,
    descriptionSnapshot,
    priceEgpSnapshot,
    estimatedMinutesSnapshot,
    categoryIdSnapshot,
    governorateSnapshot,
    addressSnapshot,
    contactPhoneSnapshot,
    whatsappNumberSnapshot,
    imageUrlSnapshot,
    pricingNoteSnapshot,
    approvedRevision,
    providerProfile,
    category,
    directoryShowContactButtons:
      store.platformSettings.directoryShowContactButtons ?? true,
  };
}

function saveScanInternal(
  store: DemoStoreSchema,
  actor: DemoUser,
  input: SaveDiagnosticScanInput,
): VehicleScanSummary {
  const vehicle = store.vehicles.find((v) => v.id === input.vehicleId);
  if (!vehicle) {
    throw new DataLayerError("NOT_FOUND", {
      en: "Vehicle not found.",
      ar: "المركبة غير موجودة.",
    });
  }
  assertResourceOwnership(actor, vehicle.ownerUserId);

  // Idempotent guard: prevent duplicate saved scans on repeated clicks or replays.
  const existing = store.scans.find(
    (s) =>
      s.ownerUserId === actor.id &&
      s.clientRequestId &&
      s.clientRequestId === input.clientRequestId,
  );
  if (existing) {
    return existing;
  }

  const enrichedCodes = input.codes.map((entry) =>
    buildDiagnosticCode(
      entry.code,
      entry.severity,
      entry.description,
      store.dtcKnowledge,
    ),
  );
  const derived = deriveStatusFromCodes(enrichedCodes, input.isSimulated);
  const now = new Date();
  const formattedTimeEn = now.toLocaleTimeString("en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
  const formattedTimeAr = now.toLocaleTimeString("ar-EG", {
    hour: "2-digit",
    minute: "2-digit",
  });

  const voltMatch = /^([0-9]+(?:\.[0-9]+)?)\s*V?$/i.exec(
    input.batteryVoltage?.trim() ?? "",
  );
  const parsedVolt = voltMatch?.[1] ? Number(voltMatch[1]) : undefined;

  const newScan: VehicleScanSummary = {
    id: makeId("scn"),
    vehicleId: vehicle.id,
    ownerUserId: actor.id,
    scannedAt: {
      en: `${formattedTimeEn} · Today`,
      ar: `${formattedTimeAr} · اليوم`,
    },
    createdAtIso: now.toISOString(),
    status: input.statusOverride ?? derived.status,
    statusLabel: input.statusLabelOverride ?? derived.statusLabel,
    dtcCount: enrichedCodes.length,
    sourceType: input.sourceType,
    verificationStatus:
      input.isSimulated ||
      input.sourceType === "simulator" ||
      input.sourceType === "ble_simulated"
        ? "simulated"
        : input.sourceType === "ble_live"
          ? "device_unverified"
          : "user_reported",
    isSimulated: input.isSimulated,
    adapterName: input.adapterName,
    clientRequestId: input.clientRequestId,
    scenarioId: input.scenarioId,
    rpm: input.rpm,
    batteryVoltage: input.batteryVoltage || "—",
    coolantTempC: input.coolantTempC ?? 0,
    readings: {
      ...(typeof input.rpm === "number"
        ? { rpm: { value: input.rpm, unit: "rpm" as const } }
        : {}),
      ...(parsedVolt !== undefined && Number.isFinite(parsedVolt)
        ? { batteryVoltage: { value: Math.round(parsedVolt * 10) / 10, unit: "V" as const } }
        : {}),
      ...(typeof input.coolantTempC === "number"
        ? { coolantTempC: { value: input.coolantTempC, unit: "°C" as const } }
        : {}),
    },
    codes: enrichedCodes,
    recommendation: input.recommendationOverride ?? derived.recommendation,
  };

  store.scans = [newScan, ...store.scans];
  appendAudit(store, actor, "driver.scan_recorded", "scan", newScan.id, {
    en: `Saved ${input.sourceType} scan (${enrichedCodes.length} DTCs) for ${vehicle.makeModel}`,
    ar: `حفظ فحص (${input.sourceType}) بعدد ${enrichedCodes.length} أكواد للمركبة ${vehicle.makeModel}`,
  });
  writeDemoStore(store);
  return newScan;
}

export const driverService = {
  async getWorkspace(): Promise<DriverWorkspaceData> {
    if (isApiMode()) {
      return veyroHttpRequest<DriverWorkspaceData>("/driver/workspace", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const ownedVehicles = store.vehicles.filter(
        (vehicle) => vehicle.ownerUserId === actor.id,
      );
      const ownedScans = store.scans
        .filter((scan) => scan.ownerUserId === actor.id)
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

      const vehiclesWithScan = ownedVehicles.map((vehicle) =>
        attachLatestScan(vehicle, ownedScans),
      );

      const storedActiveId = store.activeVehicleByUser[actor.id] ?? null;
      const activeVehicleId =
        storedActiveId && ownedVehicles.some((v) => v.id === storedActiveId)
          ? storedActiveId
          : (ownedVehicles[0]?.id ?? null);

      return {
        ownerUser: actor,
        activeVehicleId,
        vehicles: vehiclesWithScan,
        scanHistory: ownedScans,
        platformSettings: store.platformSettings,
        preferences: resolveDriverPreferences(store, actor),
      };
    });
  },

  async setActiveVehicle(vehicleId: string): Promise<string> {
    if (isApiMode()) {
      const res = await veyroHttpRequest<{ activeVehicleId: string }>(
        `/driver/vehicles/${encodeURIComponent(vehicleId)}/active`,
        {
          method: "PUT",
          body: JSON.stringify({}),
        },
      );
      return res.activeVehicleId;
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const vehicle = store.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Vehicle not found.",
          ar: "المركبة غير موجودة.",
        });
      }
      assertResourceOwnership(actor, vehicle.ownerUserId);

      store.activeVehicleByUser = {
        ...store.activeVehicleByUser,
        [actor.id]: vehicle.id,
      };
      appendAudit(store, actor, "driver.active_vehicle_changed", "vehicle", vehicle.id, {
        en: `Selected ${vehicle.makeModel} as active vehicle`,
        ar: `تحديد ${vehicle.makeModel} كمركبة نشطة`,
      });
      writeDemoStore(store);
      return vehicle.id;
    });
  },

  async getVehicleById(vehicleId: string): Promise<DriverVehicleDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<DriverVehicleDetailData>(
        `/driver/vehicles/${encodeURIComponent(vehicleId)}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const vehicle = store.vehicles.find((v) => v.id === vehicleId);
      if (!vehicle) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Vehicle record was not found in the demo store.",
          ar: "سجل المركبة غير موجود في البيانات التجريبية.",
        });
      }
      assertResourceOwnership(actor, vehicle.ownerUserId);

      const vehicleScans = store.scans
        .filter((scan) => scan.vehicleId === vehicle.id && scan.ownerUserId === actor.id)
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso));

      const ownedVehicles = store.vehicles.filter((v) => v.ownerUserId === actor.id);
      const storedActive = store.activeVehicleByUser[actor.id] ?? null;
      const effectiveActive =
        storedActive && ownedVehicles.some((v) => v.id === storedActive)
          ? storedActive
          : (ownedVehicles[0]?.id ?? null);

      return {
        ownerUser: actor,
        vehicle: attachLatestScan(vehicle, vehicleScans),
        scans: vehicleScans,
        isActive: effectiveActive === vehicle.id,
        preferences: resolveDriverPreferences(store, actor),
      };
    });
  },

  async createVehicle(input: VehicleInput): Promise<VehicleRecord> {
    if (isApiMode()) {
      return veyroHttpRequest<VehicleRecord>("/driver/vehicles", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const ownedVehicles = store.vehicles.filter(
        (vehicle) => vehicle.ownerUserId === actor.id,
      );
      const maxVehicles = store.platformSettings.maxVehiclesPerDriver;
      if (ownedVehicles.length >= maxVehicles) {
        throw new DataLayerError("CONFLICT", {
          en: `Vehicle limit reached (${maxVehicles} max per driver under platform settings).`,
          ar: `تم بلوغ الحد الأقصى للمركبات (${maxVehicles} مركبات وفق إعدادات المنصة).`,
        });
      }

      const now = new Date().toISOString();
      const make = input.make.trim();
      const model = input.model.trim();
      const newVehicle: VehicleRecord = {
        id: makeId("veh"),
        ownerUserId: actor.id,
        nickname: input.nickname?.trim() || undefined,
        make,
        model,
        makeModel: `${make} ${model}`.trim(),
        year: input.year,
        trim: input.trim?.trim() || undefined,
        plateNumber: input.plateNumber?.trim() || undefined,
        vinMasked: input.vinMasked?.trim().toUpperCase() || undefined,
        mileageKm: input.mileageKm,
        fuelType: input.fuelType,
        obdPaired: input.obdPaired,
        updatedAt: now,
      };

      store.vehicles = [...store.vehicles, newVehicle];
      const currentActive = store.activeVehicleByUser[actor.id];
      if (
        input.setAsActive ||
        !currentActive ||
        !ownedVehicles.some((v) => v.id === currentActive)
      ) {
        store.activeVehicleByUser = {
          ...store.activeVehicleByUser,
          [actor.id]: newVehicle.id,
        };
      }

      appendAudit(store, actor, "driver.vehicle_created", "vehicle", newVehicle.id, {
        en: `Added ${newVehicle.makeModel} (${newVehicle.year}) to garage`,
        ar: `إضافة ${newVehicle.makeModel} (${newVehicle.year}) إلى المرآب`,
      });
      writeDemoStore(store);
      return newVehicle;
    });
  },

  async updateVehicle(
    vehicleId: string,
    input: VehicleInput,
  ): Promise<VehicleRecord> {
    if (isApiMode()) {
      return veyroHttpRequest<VehicleRecord>(
        `/driver/vehicles/${encodeURIComponent(vehicleId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const idx = store.vehicles.findIndex((v) => v.id === vehicleId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Vehicle not found.",
          ar: "المركبة غير موجودة.",
        });
      }

      const current = store.vehicles[idx]!;
      assertResourceOwnership(actor, current.ownerUserId);

      const make = input.make.trim();
      const model = input.model.trim();
      const updated: VehicleRecord = {
        ...current,
        nickname: input.nickname?.trim() || undefined,
        make,
        model,
        makeModel: `${make} ${model}`.trim(),
        year: input.year,
        trim: input.trim?.trim() || undefined,
        plateNumber: input.plateNumber?.trim() || undefined,
        vinMasked: input.vinMasked?.trim().toUpperCase() || undefined,
        mileageKm: input.mileageKm,
        fuelType: input.fuelType,
        obdPaired: input.obdPaired,
        updatedAt: new Date().toISOString(),
      };

      store.vehicles[idx] = updated;
      if (input.setAsActive) {
        store.activeVehicleByUser = {
          ...store.activeVehicleByUser,
          [actor.id]: updated.id,
        };
      }

      appendAudit(store, actor, "driver.vehicle_updated", "vehicle", updated.id, {
        en: `Updated ${updated.makeModel} details`,
        ar: `تحديث بيانات ${updated.makeModel}`,
      });
      writeDemoStore(store);
      return updated;
    });
  },

  async removeVehicle(vehicleId: string): Promise<{
    removedVehicleId: string;
    removedScanCount: number;
    removedMaintenanceRecordCount: number;
    removedMaintenanceReminderCount: number;
    nextActiveVehicleId: string | null;
  }> {
    if (isApiMode()) {
      return veyroHttpRequest(`/driver/vehicles/${encodeURIComponent(vehicleId)}`, {
        method: "DELETE",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const vehicle = requireOwnedVehicle(store, actor, vehicleId);

      const linkedScans = store.scans.filter(
        (scan) => scan.vehicleId === vehicleId && scan.ownerUserId === actor.id,
      );
      const linkedRecords = store.maintenanceRecords.filter(
        (rec) => rec.vehicleId === vehicleId && rec.ownerUserId === actor.id,
      );
      const linkedReminders = store.maintenanceReminders.filter(
        (rem) => rem.vehicleId === vehicleId && rem.ownerUserId === actor.id,
      );

      store.scans = store.scans.filter(
        (scan) => !(scan.vehicleId === vehicleId && scan.ownerUserId === actor.id),
      );
      store.maintenanceRecords = store.maintenanceRecords.filter(
        (rec) => !(rec.vehicleId === vehicleId && rec.ownerUserId === actor.id),
      );
      store.maintenanceReminders = store.maintenanceReminders.filter(
        (rem) => !(rem.vehicleId === vehicleId && rem.ownerUserId === actor.id),
      );
      store.vehicles = store.vehicles.filter((v) => v.id !== vehicleId);

      const remainingOwned = store.vehicles.filter(
        (v) => v.ownerUserId === actor.id,
      );
      const currentActive = store.activeVehicleByUser[actor.id];
      const nextActiveVehicleId =
        currentActive === vehicleId ||
        !remainingOwned.some((v) => v.id === currentActive)
          ? (remainingOwned[0]?.id ?? null)
          : (currentActive ?? null);

      store.activeVehicleByUser = {
        ...store.activeVehicleByUser,
        [actor.id]: nextActiveVehicleId,
      };

      appendAudit(store, actor, "driver.vehicle_removed", "vehicle", vehicleId, {
        en: `Removed ${vehicle.makeModel} (${linkedScans.length} scan(s), ${linkedRecords.length} record(s), ${linkedReminders.length} reminder(s))`,
        ar: `حذف ${vehicle.makeModel} (${linkedScans.length} فحص، ${linkedRecords.length} سجل صيانة، ${linkedReminders.length} تذكير)`,
      });
      writeDemoStore(store);

      return {
        removedVehicleId: vehicleId,
        removedScanCount: linkedScans.length,
        removedMaintenanceRecordCount: linkedRecords.length,
        removedMaintenanceReminderCount: linkedReminders.length,
        nextActiveVehicleId,
      };
    });
  },

  async saveDiagnosticScan(
    input: SaveDiagnosticScanInput,
  ): Promise<VehicleScanSummary> {
    if (isApiMode()) {
      return veyroHttpRequest<VehicleScanSummary>("/driver/scans", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");
      return saveScanInternal(store, actor, input);
    });
  },

  async importDiagnosticUpload(input: {
    vehicleId: string;
    clientRequestId: string;
    format: "json" | "csv";
    rawContent: string;
  }): Promise<VehicleScanSummary> {
    if (!isApiMode()) {
      throw new DataLayerError("VALIDATION", {
        en: "Use client-side parse + saveDiagnosticScan in demo mode.",
        ar: "يتم التحليل وحفظ الفحص محلياً في وضع العرض.",
      });
    }
    return veyroHttpRequest<VehicleScanSummary>("/driver/scans/import", {
      method: "POST",
      body: JSON.stringify(input),
    });
  },

  async getScanById(scanId: string): Promise<DriverScanDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<DriverScanDetailData>(
        `/driver/scans/${encodeURIComponent(scanId)}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const scan = store.scans.find((s) => s.id === scanId);
      if (!scan) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Diagnostic scan record was not found.",
          ar: "سجل الفحص التشخيصي غير موجود.",
        });
      }
      assertResourceOwnership(actor, scan.ownerUserId);

      const vehicle =
        store.vehicles.find((v) => v.id === scan.vehicleId && v.ownerUserId === actor.id) ??
        null;
      const activeVehicleId = store.activeVehicleByUser[actor.id] ?? null;

      return {
        ownerUser: actor,
        scan,
        vehicle,
        isVehicleActive: Boolean(vehicle && activeVehicleId === vehicle.id),
        preferences: resolveDriverPreferences(store, actor),
        allowAiDiagnosticHandoff: store.platformSettings.allowAiDiagnosticHandoff,
      };
    });
  },

  async recordSimulatedScan(vehicleId: string): Promise<VehicleScanSummary> {
    if (isApiMode()) {
      return this.saveDiagnosticScan({
        vehicleId,
        sourceType: "simulator",
        isSimulated: true,
        adapterName: "VEYRO Simulator (Simulated)",
        clientRequestId: makeId("req_sim"),
        scenarioId: "normal",
        rpm: 800,
        batteryVoltage: "12.6 V",
        coolantTempC: 88,
        codes: [],
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");
      return saveScanInternal(store, actor, {
        vehicleId,
        sourceType: "simulator",
        isSimulated: true,
        adapterName: "VEYRO Simulator (Simulated)",
        clientRequestId: makeId("req_sim"),
        scenarioId: "normal",
        rpm: 800,
        batteryVoltage: "12.6 V",
        coolantTempC: 88,
        codes: [],
      });
    });
  },

  async updatePreferences(
    input: DriverPreferencesInput,
  ): Promise<DriverPreferences> {
    if (isApiMode()) {
      const updated = await veyroHttpRequest<DriverPreferences>(
        "/driver/preferences",
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
      persistLocalePreference(input.preferredLocale);
      return updated;
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const updated: DriverPreferences = {
        userId: actor.id,
        preferredLocale: input.preferredLocale,
        distanceUnit: input.distanceUnit,
        scanRemindersEnabled: input.scanRemindersEnabled,
        maintenanceAlertsEnabled: input.maintenanceAlertsEnabled,
        preferredObdProtocol: input.preferredObdProtocol,
        updatedAt: new Date().toISOString(),
      };

      store.driverPreferences = {
        ...store.driverPreferences,
        [actor.id]: updated,
      };
      persistLocalePreference(input.preferredLocale);

      appendAudit(
        store,
        actor,
        "driver.preferences_updated",
        "driver_preferences",
        actor.id,
        {
          en: `Updated driver preferences (${input.preferredLocale}, ${input.distanceUnit})`,
          ar: `تحديث تفضيلات السائق (${input.preferredLocale}، ${input.distanceUnit})`,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async getMaintenanceWorkspace(
    vehicleId?: string,
  ): Promise<DriverMaintenanceWorkspaceData> {
    if (isApiMode()) {
      const suffix = vehicleId
        ? `?vehicleId=${encodeURIComponent(vehicleId)}`
        : "";
      return veyroHttpRequest<DriverMaintenanceWorkspaceData>(
        `/driver/maintenance${suffix}`,
        {
          method: "GET",
          cache: "no-store",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const ownedVehicles = store.vehicles.filter(
        (v) => v.ownerUserId === actor.id,
      );
      const selectedVehicleId = resolveSelectedVehicleId(
        store,
        actor,
        ownedVehicles,
        vehicleId,
      );

      const records = selectedVehicleId
        ? store.maintenanceRecords
            .filter(
              (r) =>
                r.ownerUserId === actor.id && r.vehicleId === selectedVehicleId,
            )
            .sort(
              (a, b) =>
                b.serviceDateIso.localeCompare(a.serviceDateIso) ||
                b.createdAt.localeCompare(a.createdAt),
            )
        : [];

      const reminders = selectedVehicleId
        ? store.maintenanceReminders
            .filter(
              (r) =>
                r.ownerUserId === actor.id && r.vehicleId === selectedVehicleId,
            )
            .sort((a, b) => {
              if (a.status !== b.status) {
                return a.status === "active" ? -1 : 1;
              }
              return b.createdAt.localeCompare(a.createdAt);
            })
        : [];

      return {
        ownerUser: actor,
        vehicles: ownedVehicles,
        selectedVehicleId,
        records,
        reminders,
        preferences: resolveDriverPreferences(store, actor),
      };
    });
  },

  async createMaintenanceRecord(
    input: MaintenanceRecordInput,
  ): Promise<MaintenanceRecord> {
    if (isApiMode()) {
      return veyroHttpRequest<MaintenanceRecord>("/driver/maintenance/records", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const vehicle = requireOwnedVehicle(store, actor, input.vehicleId);
      const title = assertNonEmptyText(
        input.title,
        "Maintenance title",
        "عنوان الصيانة",
      );
      const serviceDateIso = assertNonEmptyText(
        input.serviceDateIso,
        "Service date",
        "تاريخ الصيانة",
      );
      const mileageKm = assertNonNegativeNumber(
        input.mileageKm,
        "Mileage (km)",
        "عداد المسافة (كم)",
      );
      const costEgp =
        input.costEgp !== undefined
          ? assertNonNegativeNumber(input.costEgp, "Cost (EGP)", "التكلفة (ج.م)")
          : undefined;

      const now = new Date().toISOString();
      const newRecord: MaintenanceRecord = {
        id: makeId("mnt_rec"),
        vehicleId: vehicle.id,
        ownerUserId: actor.id,
        title,
        serviceDateIso,
        mileageKm,
        costEgp,
        workshopName: input.workshopName?.trim() || undefined,
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      store.maintenanceRecords = [newRecord, ...store.maintenanceRecords];
      appendAudit(
        store,
        actor,
        "driver.maintenance_record_created",
        "maintenance_record",
        newRecord.id,
        {
          en: `Logged maintenance "${newRecord.title}" for ${vehicle.makeModel}`,
          ar: `تسجيل صيانة "${newRecord.title}" للمركبة ${vehicle.makeModel}`,
        },
      );
      writeDemoStore(store);
      return newRecord;
    });
  },

  async updateMaintenanceRecord(
    recordId: string,
    input: Partial<MaintenanceRecordInput>,
  ): Promise<MaintenanceRecord> {
    if (isApiMode()) {
      return veyroHttpRequest<MaintenanceRecord>(
        `/driver/maintenance/records/${encodeURIComponent(recordId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const idx = store.maintenanceRecords.findIndex((r) => r.id === recordId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Maintenance record not found.",
          ar: "سجل الصيانة غير موجود.",
        });
      }

      const current = store.maintenanceRecords[idx]!;
      assertResourceOwnership(actor, current.ownerUserId);

      const nextVehicleId =
        input.vehicleId !== undefined && input.vehicleId !== current.vehicleId
          ? requireOwnedVehicle(store, actor, input.vehicleId).id
          : current.vehicleId;

      const title =
        input.title !== undefined
          ? assertNonEmptyText(input.title, "Maintenance title", "عنوان الصيانة")
          : current.title;
      const serviceDateIso =
        input.serviceDateIso !== undefined
          ? assertNonEmptyText(
              input.serviceDateIso,
              "Service date",
              "تاريخ الصيانة",
            )
          : current.serviceDateIso;
      const mileageKm =
        input.mileageKm !== undefined
          ? assertNonNegativeNumber(
              input.mileageKm,
              "Mileage (km)",
              "عداد المسافة (كم)",
            )
          : current.mileageKm;
      const costEgp =
        "costEgp" in input
          ? input.costEgp !== undefined
            ? assertNonNegativeNumber(
                input.costEgp,
                "Cost (EGP)",
                "التكلفة (ج.م)",
              )
            : undefined
          : current.costEgp;

      const updated: MaintenanceRecord = {
        ...current,
        vehicleId: nextVehicleId,
        title,
        serviceDateIso,
        mileageKm,
        costEgp,
        workshopName:
          "workshopName" in input
            ? input.workshopName?.trim() || undefined
            : current.workshopName,
        notes:
          "notes" in input ? input.notes?.trim() || undefined : current.notes,
        updatedAt: new Date().toISOString(),
      };

      store.maintenanceRecords[idx] = updated;
      appendAudit(
        store,
        actor,
        "driver.maintenance_record_updated",
        "maintenance_record",
        updated.id,
        {
          en: `Updated maintenance record "${updated.title}"`,
          ar: `تحديث سجل الصيانة "${updated.title}"`,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async removeMaintenanceRecord(
    recordId: string,
  ): Promise<{ removedRecordId: string }> {
    if (isApiMode()) {
      return veyroHttpRequest<{ removedRecordId: string }>(
        `/driver/maintenance/records/${encodeURIComponent(recordId)}`,
        {
          method: "DELETE",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const current = store.maintenanceRecords.find((r) => r.id === recordId);
      if (!current) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Maintenance record not found.",
          ar: "سجل الصيانة غير موجود.",
        });
      }
      assertResourceOwnership(actor, current.ownerUserId);

      store.maintenanceRecords = store.maintenanceRecords.filter(
        (r) => r.id !== recordId,
      );
      appendAudit(
        store,
        actor,
        "driver.maintenance_record_removed",
        "maintenance_record",
        recordId,
        {
          en: `Deleted maintenance record "${current.title}"`,
          ar: `حذف سجل الصيانة "${current.title}"`,
        },
      );
      writeDemoStore(store);
      return { removedRecordId: recordId };
    });
  },

  async createMaintenanceReminder(
    input: MaintenanceReminderInput,
  ): Promise<MaintenanceReminder> {
    if (isApiMode()) {
      return veyroHttpRequest<MaintenanceReminder>(
        "/driver/maintenance/reminders",
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const vehicle = requireOwnedVehicle(store, actor, input.vehicleId);
      const title = assertNonEmptyText(
        input.title,
        "Reminder title",
        "عنوان التذكير",
      );
      const triggerFields = validateReminderTrigger(
        input.triggerType,
        input.targetMileageKm,
        input.dueDateIso,
      );

      const now = new Date().toISOString();
      const newReminder: MaintenanceReminder = {
        id: makeId("mnt_rem"),
        vehicleId: vehicle.id,
        ownerUserId: actor.id,
        title,
        triggerType: input.triggerType,
        ...triggerFields,
        status: "active",
        notes: input.notes?.trim() || undefined,
        createdAt: now,
        updatedAt: now,
      };

      store.maintenanceReminders = [newReminder, ...store.maintenanceReminders];
      appendAudit(
        store,
        actor,
        "driver.maintenance_reminder_created",
        "maintenance_reminder",
        newReminder.id,
        {
          en: `Created maintenance reminder "${newReminder.title}" for ${vehicle.makeModel}`,
          ar: `إنشاء تذكير صيانة "${newReminder.title}" للمركبة ${vehicle.makeModel}`,
        },
      );
      writeDemoStore(store);
      return newReminder;
    });
  },

  async updateMaintenanceReminder(
    reminderId: string,
    input: Partial<MaintenanceReminderInput> & {
      status?: "active" | "completed";
    },
  ): Promise<MaintenanceReminder> {
    if (isApiMode()) {
      return veyroHttpRequest<MaintenanceReminder>(
        `/driver/maintenance/reminders/${encodeURIComponent(reminderId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const idx = store.maintenanceReminders.findIndex(
        (r) => r.id === reminderId,
      );
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Maintenance reminder not found.",
          ar: "تذكير الصيانة غير موجود.",
        });
      }

      const current = store.maintenanceReminders[idx]!;
      assertResourceOwnership(actor, current.ownerUserId);

      const nextVehicleId =
        input.vehicleId !== undefined && input.vehicleId !== current.vehicleId
          ? requireOwnedVehicle(store, actor, input.vehicleId).id
          : current.vehicleId;

      const title =
        input.title !== undefined
          ? assertNonEmptyText(input.title, "Reminder title", "عنوان التذكير")
          : current.title;
      const nextTriggerType = input.triggerType ?? current.triggerType;
      const triggerFields = validateReminderTrigger(
        nextTriggerType,
        "targetMileageKm" in input
          ? input.targetMileageKm
          : current.targetMileageKm,
        "dueDateIso" in input ? input.dueDateIso : current.dueDateIso,
      );

      const now = new Date().toISOString();
      const nextStatus = input.status ?? current.status;
      const completedAt =
        nextStatus === "completed" ? (current.completedAt ?? now) : undefined;

      const updated: MaintenanceReminder = {
        ...current,
        vehicleId: nextVehicleId,
        title,
        triggerType: nextTriggerType,
        ...triggerFields,
        status: nextStatus,
        completedAt,
        notes:
          "notes" in input ? input.notes?.trim() || undefined : current.notes,
        updatedAt: now,
      };

      store.maintenanceReminders[idx] = updated;
      appendAudit(
        store,
        actor,
        "driver.maintenance_reminder_updated",
        "maintenance_reminder",
        updated.id,
        {
          en: `Updated maintenance reminder "${updated.title}"`,
          ar: `تحديث تذكير الصيانة "${updated.title}"`,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async completeMaintenanceReminder(
    reminderId: string,
  ): Promise<MaintenanceReminder> {
    if (isApiMode()) {
      return veyroHttpRequest<MaintenanceReminder>(
        `/driver/maintenance/reminders/${encodeURIComponent(reminderId)}/complete`,
        {
          method: "POST",
          body: JSON.stringify({}),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const idx = store.maintenanceReminders.findIndex(
        (r) => r.id === reminderId,
      );
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Maintenance reminder not found.",
          ar: "تذكير الصيانة غير موجود.",
        });
      }

      const current = store.maintenanceReminders[idx]!;
      assertResourceOwnership(actor, current.ownerUserId);

      const now = new Date().toISOString();
      const updated: MaintenanceReminder = {
        ...current,
        status: "completed",
        completedAt: current.completedAt ?? now,
        updatedAt: now,
      };

      store.maintenanceReminders[idx] = updated;
      appendAudit(
        store,
        actor,
        "driver.maintenance_reminder_completed",
        "maintenance_reminder",
        updated.id,
        {
          en: `Completed maintenance reminder "${updated.title}"`,
          ar: `إكمال تذكير الصيانة "${updated.title}"`,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async removeMaintenanceReminder(
    reminderId: string,
  ): Promise<{ removedReminderId: string }> {
    if (isApiMode()) {
      return veyroHttpRequest<{ removedReminderId: string }>(
        `/driver/maintenance/reminders/${encodeURIComponent(reminderId)}`,
        {
          method: "DELETE",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:write_own");

      const current = store.maintenanceReminders.find(
        (r) => r.id === reminderId,
      );
      if (!current) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Maintenance reminder not found.",
          ar: "تذكير الصيانة غير موجود.",
        });
      }
      assertResourceOwnership(actor, current.ownerUserId);

      store.maintenanceReminders = store.maintenanceReminders.filter(
        (r) => r.id !== reminderId,
      );
      appendAudit(
        store,
        actor,
        "driver.maintenance_reminder_removed",
        "maintenance_reminder",
        reminderId,
        {
          en: `Deleted maintenance reminder "${current.title}"`,
          ar: `حذف تذكير الصيانة "${current.title}"`,
        },
      );
      writeDemoStore(store);
      return { removedReminderId: reminderId };
    });
  },

  async getEligibleReports(): Promise<DriverEligibleReportsData> {
    if (isApiMode()) {
      return veyroHttpRequest<DriverEligibleReportsData>("/driver/reports", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const ownedVehiclesById = new Map(
        store.vehicles
          .filter((v) => v.ownerUserId === actor.id)
          .map((v) => [v.id, v]),
      );

      const reports: EligibleReportRow[] = store.scans
        .filter((scan) => scan.ownerUserId === actor.id)
        .sort((a, b) => b.createdAtIso.localeCompare(a.createdAtIso))
        .map((scan) => ({
          scan,
          vehicle: ownedVehiclesById.get(scan.vehicleId) ?? null,
        }));

      return {
        ownerUser: actor,
        reports,
        preferences: resolveDriverPreferences(store, actor),
      };
    });
  },

  async buildScanReportExport(
    scanId: string,
  ): Promise<ScanReportExportPayload> {
    if (isApiMode()) {
      return veyroHttpRequest<ScanReportExportPayload>(
        `/driver/reports/${encodeURIComponent(scanId)}/export`,
        {
          method: "GET",
          cache: "no-store",
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "driver:read_own");

      const scan = store.scans.find((s) => s.id === scanId);
      if (!scan) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Diagnostic scan record was not found.",
          ar: "سجل الفحص التشخيصي غير موجود.",
        });
      }
      assertResourceOwnership(actor, scan.ownerUserId);

      const vehicle =
        store.vehicles.find(
          (v) => v.id === scan.vehicleId && v.ownerUserId === actor.id,
        ) ?? null;

      return {
        reportVersion: "1.0",
        exportedAt: new Date().toISOString(),
        vehicle: vehicle
          ? {
              id: vehicle.id,
              makeModel: vehicle.makeModel,
              make: vehicle.make,
              model: vehicle.model,
              year: vehicle.year,
              trim: vehicle.trim,
              plateNumber: vehicle.plateNumber,
              vinMasked: vehicle.vinMasked,
              mileageKm: vehicle.mileageKm,
              fuelType: vehicle.fuelType,
            }
          : null,
        scan: {
          id: scan.id,
          createdAtIso: scan.createdAtIso,
          scannedAt: scan.scannedAt,
          status: scan.status,
          statusLabel: scan.statusLabel,
          sourceType: scan.sourceType,
          isSimulated: scan.isSimulated,
          adapterName: scan.adapterName,
          dtcCount: scan.dtcCount,
          rpm: scan.rpm,
          batteryVoltage: scan.batteryVoltage,
          coolantTempC: scan.coolantTempC,
          recommendation: scan.recommendation,
        },
        findings: scan.codes.map((code) => ({ ...code })),
        disclaimer: {
          en: scan.isSimulated
            ? "Simulated / demo OBD-II diagnostic snapshot generated for VEYRO evaluation. Confirm findings with a certified workshop before repairs."
            : "OBD-II diagnostic snapshot exported from VEYRO. Use alongside a physical inspection by a certified automotive technician.",
          ar: scan.isSimulated
            ? "تقرير تشخيصي تجريبي (محاكاة) صادر من فيرو لأغراض العرض. يرجى تأكيد النتائج لدى مركز صيانة معتمد قبل الإصلاح."
            : "تقرير فحص OBD-II مُصدّر من فيرو. يُستخدم كمرجع بجانب الفحص الفعلي لدى فني صيانة معتمد.",
        },
      };
    });
  },

  async getAssistantStatus(): Promise<AssistantStatusPayload> {
    if (isApiMode()) {
      return veyroHttpRequest<AssistantStatusPayload>("/driver/assistant/status", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      return {
        configured: false,
        allowAiDiagnosticHandoff: store.platformSettings.allowAiDiagnosticHandoff,
        providerMode: "veyro_rag",
        timeoutMs: 12000,
        safetyNotice: {
          en: "AI diagnostic guidance is advisory only and does not replace physical inspection by a qualified technician.",
          ar: "التوجيه التشخيصي بالذكاء الاصطناعي استرشادي فقط ولا يغني عن الفحص الفعلي لدى فني مختص.",
        },
      };
    });
  },

  async askAssistant(
    input: AskAssistantInput,
  ): Promise<AssistantChatResponse> {
    if (isApiMode()) {
      return veyroHttpRequest<AssistantChatResponse>("/driver/assistant/messages", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    throw new DataLayerError("VALIDATION", {
      en: "Real AI chatbot gateway is only active when NEXT_PUBLIC_VEYRO_DATA_SOURCE=api.",
      ar: "بوابة المساعد الذكي الفعلية تعمل في وضع الخادم الحقيقي فقط.",
    });
  },
};

function computeProviderSummaryCounts(
  services: ProviderService[],
): ProviderServiceSummaryCounts {
  let published = 0;
  let pendingReview = 0;
  let changesRequested = 0;
  let draft = 0;
  let suspendedOrUnpublished = 0;

  for (const svc of services) {
    switch (svc.status) {
      case "published":
        published += 1;
        break;
      case "pending_review":
        pendingReview += 1;
        break;
      case "changes_requested":
        changesRequested += 1;
        break;
      case "draft":
        draft += 1;
        break;
      case "suspended":
      case "unpublished":
        suspendedOrUnpublished += 1;
        break;
    }
  }

  return {
    total: services.length,
    published,
    pendingReview,
    changesRequested,
    draft,
    suspendedOrUnpublished,
  };
}

function requireOwnedProviderContext(
  store: DemoStoreSchema,
  actor: DemoUser,
): { profile: ProviderProfile; application: ProviderApplication } {
  const profile = store.providerProfiles.find(
    (p) => p.ownerUserId === actor.id,
  );
  const application = store.providerApplications.find(
    (a) => a.ownerUserId === actor.id,
  );
  if (!profile || !application) {
    throw new DataLayerError("NOT_FOUND", {
      en: "Provider profile not initialized for this account.",
      ar: "ملف مقدم الخدمة غير مهيأ لهذا الحساب.",
    });
  }
  assertResourceOwnership(actor, profile.ownerUserId);
  assertResourceOwnership(actor, application.ownerUserId);
  return { profile, application };
}

function updateProviderProfileAndApplication(
  store: DemoStoreSchema,
  actor: DemoUser,
  input: ProviderProfileUpdateInput,
  submitApplication: boolean,
): { profile: ProviderProfile; application: ProviderApplication } {
  const profileIndex = store.providerProfiles.findIndex(
    (p) => p.ownerUserId === actor.id,
  );
  const appIndex = store.providerApplications.findIndex(
    (a) => a.ownerUserId === actor.id,
  );

  if (profileIndex === -1 || appIndex === -1) {
    throw new DataLayerError("NOT_FOUND", {
      en: "Provider onboarding record was not found.",
      ar: "سجل انضمام مقدم الخدمة غير موجود.",
    });
  }

  const currentProfile = store.providerProfiles[profileIndex]!;
  const currentApp = store.providerApplications[appIndex]!;
  assertResourceOwnership(actor, currentProfile.ownerUserId);
  assertResourceOwnership(actor, currentApp.ownerUserId);

  const workshopNameEn = assertNonEmptyText(
    input.workshopNameEn,
    "Workshop name (English)",
    "اسم المركز (بالإنجليزية)",
  );
  const workshopNameAr = assertNonEmptyText(
    input.workshopNameAr,
    "Workshop name (Arabic)",
    "اسم المركز (بالعربية)",
  );
  const governorateEn = assertNonEmptyText(
    input.governorateEn,
    "Governorate (English)",
    "المحافظة (بالإنجليزية)",
  );
  const governorateAr = assertNonEmptyText(
    input.governorateAr,
    "Governorate (Arabic)",
    "المحافظة (بالعربية)",
  );
  const addressEn = assertNonEmptyText(
    input.addressSummary,
    "Workshop address",
    "عنوان المركز",
  );
  const addressAr = (input.addressSummaryAr ?? input.addressSummary).trim() || addressEn;
  const baysCount = assertNonNegativeNumber(
    input.baysCount,
    "Service bays count",
    "عدد مسارات الصيانة",
  );
  if (!Number.isInteger(baysCount) || baysCount < 1 || baysCount > 40) {
    throw new DataLayerError("VALIDATION", {
      en: "Service bays count must be a whole number between 1 and 40.",
      ar: "يجب أن يكون عدد مسارات الصيانة رقماً صحيحاً بين ١ و ٤٠.",
    });
  }
  const contactExt = assertNonEmptyText(
    input.contactExt,
    "Contact extension",
    "تحويلة التواصل",
  );
  const commercialRegRef = assertNonEmptyText(
    input.commercialRegRef,
    "Commercial registration reference",
    "الرقم المرجعي للسجل التجاري",
  ).toUpperCase();
  const capEn = assertNonEmptyText(
    input.diagnosticCapabilities,
    "Diagnostic capabilities",
    "إمكانات التشخيص",
  );
  const capAr =
    (input.diagnosticCapabilitiesAr ?? input.diagnosticCapabilities).trim() ||
    capEn;

  if (input.primaryCategoryId) {
    assertValidCategory(store, input.primaryCategoryId, true);
  }

  const now = new Date().toISOString();
  let nextStatus = currentApp.status;

  if (submitApplication) {
    if (!canTransitionOnboardingStatus(currentApp.status, "submitted", actor.role)) {
      throw new DataLayerError("CONFLICT", {
        en: `Application in status "${currentApp.status}" cannot be re-submitted.`,
        ar: `لا يمكن إعادة إرسال الطلب في الحالة الحالية (${currentApp.status}).`,
      });
    }
    nextStatus = "submitted";
  }

  const nextBio =
    "bioEn" in input || "bioAr" in input
      ? normalizeOptionalLocalized(input.bioEn, input.bioAr)
      : currentProfile.bio;

  const updatedProfile: ProviderProfile = {
    ...currentProfile,
    workshopName: {
      en: workshopNameEn,
      ar: workshopNameAr,
    },
    governorate: {
      en: governorateEn,
      ar: governorateAr,
    },
    addressSummary: {
      en: addressEn,
      ar: addressAr,
    },
    baysCount,
    contactExt,
    contactPhone:
      "contactPhone" in input
        ? input.contactPhone?.trim() || undefined
        : currentProfile.contactPhone,
    whatsappNumber:
      "whatsappNumber" in input
        ? input.whatsappNumber?.trim() || undefined
        : currentProfile.whatsappNumber,
    mapRegion: input.mapRegion ?? currentProfile.mapRegion,
    primaryCategoryId:
      "primaryCategoryId" in input
        ? input.primaryCategoryId || undefined
        : currentProfile.primaryCategoryId,
    bio: nextBio,
    onboardingStatus: nextStatus,
    updatedAt: now,
  };

  const updatedApp: ProviderApplication = {
    ...currentApp,
    commercialRegRef,
    diagnosticCapabilities: {
      en: capEn,
      ar: capAr,
    },
    primaryCategoryId:
      "primaryCategoryId" in input
        ? input.primaryCategoryId || undefined
        : currentApp.primaryCategoryId,
    applicantName:
      input.applicantName?.trim() ||
      currentApp.applicantName ||
      actor.displayName.en,
    status: nextStatus,
    submittedAt: submitApplication ? now : currentApp.submittedAt,
    updatedAt: now,
  };

  store.providerProfiles[profileIndex] = updatedProfile;
  store.providerApplications[appIndex] = updatedApp;

  appendAudit(
    store,
    actor,
    submitApplication
      ? "provider.application_submitted"
      : "provider.profile_updated",
    submitApplication ? "provider_application" : "provider_profile",
    submitApplication ? updatedApp.id : updatedProfile.id,
    {
      en: submitApplication
        ? `Submitted application for ${updatedProfile.workshopName.en}`
        : `Updated workshop profile for ${updatedProfile.workshopName.en}`,
      ar: submitApplication
        ? `تقديم طلب اعتماد مركز ${updatedProfile.workshopName.ar}`
        : `تحديث ملف مركز ${updatedProfile.workshopName.ar}`,
    },
  );

  writeDemoStore(store);
  return { profile: updatedProfile, application: updatedApp };
}

interface NormalizedServicePayload {
  categoryId: string;
  title: LocalizedText;
  description: LocalizedText;
  priceEgp: number;
  estimatedMinutes: number;
  governorate: LocalizedText;
  addressSummary: LocalizedText;
  contactPhone?: string;
  whatsappNumber?: string;
  imageUrl?: string;
  pricingNote?: LocalizedText;
  changeNote: LocalizedText;
}

function validateAndNormalizeServicePayload(
  store: DemoStoreSchema,
  profile: ProviderProfile,
  input: SaveProviderServiceInput,
  defaultChangeNote: LocalizedText,
  requireActiveCategory: boolean,
): NormalizedServicePayload {
  const category = assertValidCategory(
    store,
    input.categoryId,
    requireActiveCategory,
  );
  const titleEn = assertNonEmptyText(
    input.titleEn,
    "Service title (English)",
    "عنوان الخدمة (بالإنجليزية)",
  );
  const titleAr = assertNonEmptyText(
    input.titleAr,
    "Service title (Arabic)",
    "عنوان الخدمة (بالعربية)",
  );
  const descriptionEn = assertNonEmptyText(
    input.descriptionEn,
    "Service description (English)",
    "وصف الخدمة (بالإنجليزية)",
  );
  const descriptionAr = assertNonEmptyText(
    input.descriptionAr,
    "Service description (Arabic)",
    "وصف الخدمة (بالعربية)",
  );
  const priceEgp = assertNonNegativeNumber(
    input.priceEgp,
    "Price (EGP)",
    "السعر (ج.م)",
  );
  if (priceEgp < 1 || priceEgp > 250000) {
    throw new DataLayerError("VALIDATION", {
      en: "Price (EGP) must be between 1 and 250,000.",
      ar: "يجب أن يكون السعر بين ١ و ٢٥٠,٠٠٠ ج.م.",
    });
  }
  const estimatedMinutes = assertNonNegativeNumber(
    input.estimatedMinutes,
    "Estimated duration (minutes)",
    "المدة التقديرية (دقائق)",
  );
  if (!Number.isInteger(estimatedMinutes) || estimatedMinutes < 5 || estimatedMinutes > 1440) {
    throw new DataLayerError("VALIDATION", {
      en: "Estimated duration must be a whole number between 5 and 1,440 minutes.",
      ar: "يجب أن تكون المدة التقديرية رقماً صحيحاً بين ٥ و ١٤٤٠ دقيقة.",
    });
  }

  const imageUrl = validateServiceImageUrl(input.imageUrl);
  const governorate =
    normalizeOptionalLocalized(input.governorateEn, input.governorateAr) ??
    profile.governorate;
  const addressSummary =
    normalizeOptionalLocalized(input.addressSummaryEn, input.addressSummaryAr) ??
    profile.addressSummary;
  const contactPhone =
    "contactPhone" in input
      ? input.contactPhone?.trim() || undefined
      : profile.contactPhone;
  const whatsappNumber =
    "whatsappNumber" in input
      ? input.whatsappNumber?.trim() || undefined
      : profile.whatsappNumber;
  const pricingNote = normalizeOptionalLocalized(
    input.pricingNoteEn,
    input.pricingNoteAr,
  );
  const changeNote =
    normalizeOptionalLocalized(input.changeNoteEn, input.changeNoteAr) ??
    defaultChangeNote;

  return {
    categoryId: category.id,
    title: { en: titleEn, ar: titleAr },
    description: { en: descriptionEn, ar: descriptionAr },
    priceEgp,
    estimatedMinutes,
    governorate,
    addressSummary,
    contactPhone,
    whatsappNumber,
    imageUrl,
    pricingNote,
    changeNote,
  };
}

function createRevisionFromPayload(
  serviceId: string,
  profileId: string,
  actorUserId: string,
  version: number,
  payload: NormalizedServicePayload,
  moderationStatus: ServiceModerationStatus,
  now: string,
  extra?: {
    submittedAt?: string;
    clientRequestId?: string;
    reviewerNote?: LocalizedText;
  },
): ServiceRevision {
  return {
    id: makeId("rev"),
    serviceId,
    providerProfileId: profileId,
    version,
    titleSnapshot: payload.title,
    priceEgpSnapshot: payload.priceEgp,
    descriptionSnapshot: payload.description,
    categoryIdSnapshot: payload.categoryId,
    estimatedMinutesSnapshot: payload.estimatedMinutes,
    governorateSnapshot: payload.governorate,
    addressSnapshot: payload.addressSummary,
    contactPhoneSnapshot: payload.contactPhone,
    whatsappNumberSnapshot: payload.whatsappNumber,
    imageUrlSnapshot: payload.imageUrl,
    pricingNoteSnapshot: payload.pricingNote,
    moderationStatus,
    reviewerNote: extra?.reviewerNote,
    submittedAt: extra?.submittedAt,
    clientRequestId: extra?.clientRequestId,
    changeNote: payload.changeNote,
    createdAt: now,
    createdByUserId: actorUserId,
  };
}

function applyPayloadToRevision(
  existing: ServiceRevision,
  payload: NormalizedServicePayload,
  moderationStatus: ServiceModerationStatus,
  extra?: {
    submittedAt?: string;
    clientRequestId?: string;
  },
): ServiceRevision {
  return {
    ...existing,
    titleSnapshot: payload.title,
    priceEgpSnapshot: payload.priceEgp,
    descriptionSnapshot: payload.description,
    categoryIdSnapshot: payload.categoryId,
    estimatedMinutesSnapshot: payload.estimatedMinutes,
    governorateSnapshot: payload.governorate,
    addressSnapshot: payload.addressSummary,
    contactPhoneSnapshot: payload.contactPhone,
    whatsappNumberSnapshot: payload.whatsappNumber,
    imageUrlSnapshot: payload.imageUrl,
    pricingNoteSnapshot: payload.pricingNote,
    moderationStatus,
    submittedAt: extra?.submittedAt ?? existing.submittedAt,
    clientRequestId: extra?.clientRequestId ?? existing.clientRequestId,
    changeNote: payload.changeNote,
  };
}

function getNextRevisionVersion(
  store: DemoStoreSchema,
  serviceId: string,
): number {
  let maxVersion = 0;
  for (const rev of store.serviceRevisions) {
    if (rev.serviceId === serviceId && rev.version > maxVersion) {
      maxVersion = rev.version;
    }
  }
  return maxVersion + 1;
}

function submitServiceForModerationInternal(
  store: DemoStoreSchema,
  actor: DemoUser,
  profile: ProviderProfile,
  input: SubmitProviderServiceInput,
): {
  service: ProviderService;
  revision: ServiceRevision;
  moderation: ServiceModerationRecord;
} {
  assertProviderCanSubmitModeration(profile);
  const clientRequestId = assertNonEmptyText(
    input.clientRequestId,
    "Submission request ID",
    "معرّف طلب الإرسال",
  );

  // Idempotency guard: prevent duplicate submissions/revisions on retries.
  const existingModeration = store.serviceModerations.find(
    (m) =>
      m.ownerUserId === actor.id &&
      m.clientRequestId &&
      m.clientRequestId === clientRequestId,
  );
  if (existingModeration) {
    const existingService = store.services.find(
      (s) => s.id === existingModeration.serviceId,
    );
    const existingRevision = store.serviceRevisions.find(
      (r) => r.id === existingModeration.revisionId,
    );
    if (existingService && existingRevision) {
      return {
        service: existingService,
        revision: existingRevision,
        moderation: existingModeration,
      };
    }
  }

  const payload = validateAndNormalizeServicePayload(
    store,
    profile,
    input,
    {
      en: "Submitted revision for moderation review",
      ar: "إرسال الإصدار للمراجعة والاعتماد",
    },
    true,
  );
  const now = new Date().toISOString();

  if (!input.serviceId) {
    const serviceId = makeId("svc");
    const revision = createRevisionFromPayload(
      serviceId,
      profile.id,
      actor.id,
      1,
      payload,
      "pending_review",
      now,
      { submittedAt: now, clientRequestId },
    );
    const service: ProviderService = {
      id: serviceId,
      providerProfileId: profile.id,
      ownerUserId: actor.id,
      categoryId: payload.categoryId,
      title: payload.title,
      description: payload.description,
      priceEgp: payload.priceEgp,
      estimatedMinutes: payload.estimatedMinutes,
      status: "pending_review",
      currentRevisionId: revision.id,
      governorate: payload.governorate,
      addressSummary: payload.addressSummary,
      contactPhone: payload.contactPhone,
      whatsappNumber: payload.whatsappNumber,
      imageUrl: payload.imageUrl,
      pricingNote: payload.pricingNote,
      lastSubmittedAt: now,
      updatedAt: now,
    };
    const moderation: ServiceModerationRecord = {
      id: makeId("mod"),
      serviceId: service.id,
      revisionId: revision.id,
      providerProfileId: profile.id,
      ownerUserId: actor.id,
      status: "pending_review",
      snapshotVersion: revision.version,
      submittedAt: now,
      submittedByUserId: actor.id,
      clientRequestId,
    };

    store.services = [service, ...store.services];
    store.serviceRevisions = [revision, ...store.serviceRevisions];
    store.serviceModerations = [moderation, ...store.serviceModerations];

    appendAudit(store, actor, "provider.service_submitted", "service", service.id, {
      en: `Submitted "${service.title.en}" v${revision.version} for review`,
      ar: `إرسال "${service.title.ar}" الإصدار ${revision.version} للمراجعة`,
    });
    writeDemoStore(store);
    return { service, revision, moderation };
  }

  const serviceIdx = store.services.findIndex((s) => s.id === input.serviceId);
  if (serviceIdx === -1) {
    throw new DataLayerError("NOT_FOUND", {
      en: "Service was not found.",
      ar: "الخدمة غير موجودة.",
    });
  }
  const currentService = store.services[serviceIdx]!;
  assertResourceOwnership(actor, currentService.ownerUserId);

  const isLivePublished =
    currentService.status === "published" &&
    Boolean(currentService.approvedRevisionId);
  const nextServiceStatus = isLivePublished ? "published" : "pending_review";
  assertServiceTransitionAllowed(
    actor.role,
    currentService.status,
    nextServiceStatus,
  );

  const currentRevIdx = store.serviceRevisions.findIndex(
    (r) => r.id === currentService.currentRevisionId,
  );
  const currentRev =
    currentRevIdx !== -1 ? store.serviceRevisions[currentRevIdx]! : null;

  let revision: ServiceRevision;
  const canReuseCurrentRevision =
    currentRev &&
    currentRev.id !== currentService.approvedRevisionId &&
    (currentRev.moderationStatus === "draft" ||
      currentRev.moderationStatus === undefined);

  if (canReuseCurrentRevision && currentRev) {
    revision = applyPayloadToRevision(currentRev, payload, "pending_review", {
      submittedAt: now,
      clientRequestId,
    });
    store.serviceRevisions[currentRevIdx] = revision;
  } else {
    revision = createRevisionFromPayload(
      currentService.id,
      profile.id,
      actor.id,
      getNextRevisionVersion(store, currentService.id),
      payload,
      "pending_review",
      now,
      { submittedAt: now, clientRequestId },
    );
    store.serviceRevisions = [revision, ...store.serviceRevisions];
  }

  // Keep live published fields & approvedRevisionId untouched while new revision is reviewed.
  const updatedService: ProviderService = isLivePublished
    ? {
        ...currentService,
        currentRevisionId: revision.id,
        lastSubmittedAt: now,
        updatedAt: now,
      }
    : {
        ...currentService,
        categoryId: payload.categoryId,
        title: payload.title,
        description: payload.description,
        priceEgp: payload.priceEgp,
        estimatedMinutes: payload.estimatedMinutes,
        governorate: payload.governorate,
        addressSummary: payload.addressSummary,
        contactPhone: payload.contactPhone,
        whatsappNumber: payload.whatsappNumber,
        imageUrl: payload.imageUrl,
        pricingNote: payload.pricingNote,
        status: nextServiceStatus,
        currentRevisionId: revision.id,
        lastSubmittedAt: now,
        updatedAt: now,
      };

  const moderation: ServiceModerationRecord = {
    id: makeId("mod"),
    serviceId: updatedService.id,
    revisionId: revision.id,
    providerProfileId: profile.id,
    ownerUserId: actor.id,
    status: "pending_review",
    snapshotVersion: revision.version,
    submittedAt: now,
    submittedByUserId: actor.id,
    clientRequestId,
  };

  store.services[serviceIdx] = updatedService;
  store.serviceModerations = [moderation, ...store.serviceModerations];

  appendAudit(
    store,
    actor,
    "provider.service_submitted",
    "service",
    updatedService.id,
    {
      en: `Submitted "${payload.title.en}" v${revision.version} for review`,
      ar: `إرسال "${payload.title.ar}" الإصدار ${revision.version} للمراجعة`,
    },
  );
  writeDemoStore(store);
  return { service: updatedService, revision, moderation };
}

export const providerService = {
  async getWorkspace(): Promise<ProviderWorkspaceData> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderWorkspaceData>("/provider/workspace", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:read_own");

      const { profile, application } = requireOwnedProviderContext(store, actor);

      const services = store.services.filter(
        (s) => s.ownerUserId === actor.id,
      );
      const revisions = store.serviceRevisions.filter(
        (r) => r.providerProfileId === profile.id,
      );
      const serviceModerations = store.serviceModerations
        .filter((m) => m.ownerUserId === actor.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      const bookings = store.bookings.filter(
        (b) => b.ownerUserId === actor.id,
      );

      const ownedTargetIds = new Set<string>([
        profile.id,
        application.id,
        ...services.map((s) => s.id),
        ...serviceModerations.map((m) => m.id),
      ]);
      const recentReviewActivity = store.auditEvents
        .filter(
          (event) =>
            ownedTargetIds.has(event.targetId) &&
            (event.targetType === "provider_application" ||
              event.targetType === "provider_profile" ||
              event.targetType === "service" ||
              event.targetType === "service_moderation"),
        )
        .slice(0, 12);

      return {
        ownerUser: actor,
        profile,
        application,
        categories: store.categories.filter((c) => c.active),
        services,
        revisions,
        serviceModerations,
        bookings,
        summaryCounts: computeProviderSummaryCounts(services),
        recentReviewActivity,
      };
    });
  },

  async saveOnboardingProfile(
    input: ProviderProfileUpdateInput,
    submitApplication: boolean,
  ): Promise<{ profile: ProviderProfile; application: ProviderApplication }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        profile: ProviderProfile;
        application: ProviderApplication;
      }>("/provider/onboarding", {
        method: "PUT",
        body: JSON.stringify({
          ...input,
          submitImmediately: submitApplication,
        }),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");
      return updateProviderProfileAndApplication(
        store,
        actor,
        input,
        submitApplication,
      );
    });
  },

  async updateProviderProfile(
    input: ProviderProfileUpdateInput,
  ): Promise<{ profile: ProviderProfile; application: ProviderApplication }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        profile: ProviderProfile;
        application: ProviderApplication;
      }>("/provider/profile", {
        method: "PUT",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");
      return updateProviderProfileAndApplication(store, actor, input, false);
    });
  },

  async getServiceDetailForOwner(
    serviceId: string,
  ): Promise<ProviderServiceDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderServiceDetailData>(
        `/provider/services/${encodeURIComponent(serviceId)}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:read_own");

      const service = store.services.find((s) => s.id === serviceId);
      if (!service) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service was not found.",
          ar: "الخدمة غير موجودة.",
        });
      }
      assertResourceOwnership(actor, service.ownerUserId);

      const { profile, application } = requireOwnedProviderContext(store, actor);

      const revisions = store.serviceRevisions
        .filter((r) => r.serviceId === service.id)
        .sort(
          (a, b) =>
            b.version - a.version || b.createdAt.localeCompare(a.createdAt),
        );
      const currentRevision =
        revisions.find((r) => r.id === service.currentRevisionId) ??
        revisions[0] ??
        null;
      const approvedRevision = service.approvedRevisionId
        ? (revisions.find((r) => r.id === service.approvedRevisionId) ?? null)
        : null;
      const moderations = store.serviceModerations
        .filter((m) => m.serviceId === service.id && m.ownerUserId === actor.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));

      return {
        ownerUser: actor,
        profile,
        application,
        categories: store.categories.filter((c) => c.active),
        service,
        revisions,
        currentRevision,
        approvedRevision,
        moderations,
      };
    });
  },

  async saveServiceDraft(
    input: SaveProviderServiceInput,
  ): Promise<{ service: ProviderService; revision: ServiceRevision }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        service: ProviderService;
        revision: ServiceRevision;
      }>("/provider/services/draft", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");
      const { profile } = requireOwnedProviderContext(store, actor);

      const payload = validateAndNormalizeServicePayload(
        store,
        profile,
        input,
        { en: "Saved private draft", ar: "حفظ مسودة خاصة" },
        !input.serviceId,
      );
      const now = new Date().toISOString();

      if (!input.serviceId) {
        const serviceId = makeId("svc");
        const revision = createRevisionFromPayload(
          serviceId,
          profile.id,
          actor.id,
          1,
          payload,
          "draft",
          now,
        );
        const service: ProviderService = {
          id: serviceId,
          providerProfileId: profile.id,
          ownerUserId: actor.id,
          categoryId: payload.categoryId,
          title: payload.title,
          description: payload.description,
          priceEgp: payload.priceEgp,
          estimatedMinutes: payload.estimatedMinutes,
          status: "draft",
          currentRevisionId: revision.id,
          governorate: payload.governorate,
          addressSummary: payload.addressSummary,
          contactPhone: payload.contactPhone,
          whatsappNumber: payload.whatsappNumber,
          imageUrl: payload.imageUrl,
          pricingNote: payload.pricingNote,
          updatedAt: now,
        };

        store.services = [service, ...store.services];
        store.serviceRevisions = [revision, ...store.serviceRevisions];
        appendAudit(store, actor, "provider.service_draft_created", "service", service.id, {
          en: `Saved draft for "${service.title.en}"`,
          ar: `حفظ مسودة خدمة "${service.title.ar}"`,
        });
        writeDemoStore(store);
        return { service, revision };
      }

      const serviceIdx = store.services.findIndex((s) => s.id === input.serviceId);
      if (serviceIdx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service was not found.",
          ar: "الخدمة غير موجودة.",
        });
      }
      const currentService = store.services[serviceIdx]!;
      assertResourceOwnership(actor, currentService.ownerUserId);

      const nextStatus =
        currentService.status === "published"
          ? "published"
          : currentService.status === "changes_requested"
            ? "changes_requested"
            : currentService.status === "suspended"
              ? "suspended"
              : "draft";
      assertServiceTransitionAllowed(actor.role, currentService.status, nextStatus);

      const currentRevIdx = store.serviceRevisions.findIndex(
        (r) => r.id === currentService.currentRevisionId,
      );
      const currentRev =
        currentRevIdx !== -1 ? store.serviceRevisions[currentRevIdx]! : null;

      const targetRevStatus: ServiceModerationStatus = "draft";

      let revision: ServiceRevision;
      const canEditRevisionInPlace =
        currentRev &&
        currentRev.id !== currentService.approvedRevisionId &&
        (currentRev.moderationStatus === "draft" ||
          currentRev.moderationStatus === undefined);

      if (canEditRevisionInPlace && currentRev) {
        revision = applyPayloadToRevision(currentRev, payload, targetRevStatus);
        store.serviceRevisions[currentRevIdx] = revision;
      } else {
        revision = createRevisionFromPayload(
          currentService.id,
          profile.id,
          actor.id,
          getNextRevisionVersion(store, currentService.id),
          payload,
          "draft",
          now,
        );
        store.serviceRevisions = [revision, ...store.serviceRevisions];
      }

      const updatedService: ProviderService =
        currentService.status === "published"
          ? {
              ...currentService,
              currentRevisionId: revision.id,
              updatedAt: now,
            }
          : {
              ...currentService,
              categoryId: payload.categoryId,
              title: payload.title,
              description: payload.description,
              priceEgp: payload.priceEgp,
              estimatedMinutes: payload.estimatedMinutes,
              governorate: payload.governorate,
              addressSummary: payload.addressSummary,
              contactPhone: payload.contactPhone,
              whatsappNumber: payload.whatsappNumber,
              imageUrl: payload.imageUrl,
              pricingNote: payload.pricingNote,
              status: nextStatus,
              currentRevisionId: revision.id,
              updatedAt: now,
            };

      store.services[serviceIdx] = updatedService;
      appendAudit(
        store,
        actor,
        "provider.service_draft_saved",
        "service",
        updatedService.id,
        {
          en: `Saved private draft v${revision.version} for "${payload.title.en}"`,
          ar: `حفظ المسودة الخاصة (الإصدار ${revision.version}) لخدمة "${payload.title.ar}"`,
        },
      );
      writeDemoStore(store);
      return { service: updatedService, revision };
    });
  },

  async submitServiceForReview(input: SubmitProviderServiceInput): Promise<{
    service: ProviderService;
    revision: ServiceRevision;
    moderation: ServiceModerationRecord;
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        service: ProviderService;
        revision: ServiceRevision;
        moderation: ServiceModerationRecord;
      }>("/provider/services/submit", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");
      const { profile } = requireOwnedProviderContext(store, actor);
      return submitServiceForModerationInternal(store, actor, profile, input);
    });
  },

  async resubmitServiceRevision(
    serviceId: string,
    input: ResubmitProviderServiceInput,
  ): Promise<{
    service: ProviderService;
    revision: ServiceRevision;
    moderation: ServiceModerationRecord;
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        service: ProviderService;
        revision: ServiceRevision;
        moderation: ServiceModerationRecord;
      }>(`/provider/services/${encodeURIComponent(serviceId)}/resubmit`, {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");
      const { profile } = requireOwnedProviderContext(store, actor);

      const service = store.services.find((s) => s.id === serviceId);
      if (!service) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service was not found.",
          ar: "الخدمة غير موجودة.",
        });
      }
      assertResourceOwnership(actor, service.ownerUserId);

      const currentRevision = store.serviceRevisions.find(
        (r) => r.id === service.currentRevisionId,
      );

      const mergedInput: SubmitProviderServiceInput = {
        serviceId: service.id,
        categoryId:
          input.categoryId ??
          currentRevision?.categoryIdSnapshot ??
          service.categoryId,
        titleEn:
          input.titleEn ??
          currentRevision?.titleSnapshot.en ??
          service.title.en,
        titleAr:
          input.titleAr ??
          currentRevision?.titleSnapshot.ar ??
          service.title.ar,
        descriptionEn:
          input.descriptionEn ??
          currentRevision?.descriptionSnapshot?.en ??
          service.description.en,
        descriptionAr:
          input.descriptionAr ??
          currentRevision?.descriptionSnapshot?.ar ??
          service.description.ar,
        priceEgp:
          input.priceEgp ??
          currentRevision?.priceEgpSnapshot ??
          service.priceEgp,
        estimatedMinutes:
          input.estimatedMinutes ??
          currentRevision?.estimatedMinutesSnapshot ??
          service.estimatedMinutes,
        governorateEn:
          input.governorateEn ??
          currentRevision?.governorateSnapshot?.en ??
          service.governorate?.en ??
          profile.governorate.en,
        governorateAr:
          input.governorateAr ??
          currentRevision?.governorateSnapshot?.ar ??
          service.governorate?.ar ??
          profile.governorate.ar,
        addressSummaryEn:
          input.addressSummaryEn ??
          currentRevision?.addressSnapshot?.en ??
          service.addressSummary?.en ??
          profile.addressSummary.en,
        addressSummaryAr:
          input.addressSummaryAr ??
          currentRevision?.addressSnapshot?.ar ??
          service.addressSummary?.ar ??
          profile.addressSummary.ar,
        contactPhone:
          "contactPhone" in input
            ? input.contactPhone
            : (currentRevision?.contactPhoneSnapshot ??
              service.contactPhone ??
              profile.contactPhone),
        whatsappNumber:
          "whatsappNumber" in input
            ? input.whatsappNumber
            : (currentRevision?.whatsappNumberSnapshot ??
              service.whatsappNumber ??
              profile.whatsappNumber),
        imageUrl:
          "imageUrl" in input
            ? input.imageUrl
            : (currentRevision?.imageUrlSnapshot ?? service.imageUrl),
        pricingNoteEn:
          input.pricingNoteEn ??
          currentRevision?.pricingNoteSnapshot?.en ??
          service.pricingNote?.en,
        pricingNoteAr:
          input.pricingNoteAr ??
          currentRevision?.pricingNoteSnapshot?.ar ??
          service.pricingNote?.ar,
        changeNoteEn:
          input.changeNoteEn ??
          currentRevision?.changeNote.en ??
          "Updated revision and resubmitted for review",
        changeNoteAr:
          input.changeNoteAr ??
          currentRevision?.changeNote.ar ??
          "تحديث الإصدار وإعادة إرساله للمراجعة",
        clientRequestId: input.clientRequestId,
      };

      return submitServiceForModerationInternal(
        store,
        actor,
        profile,
        mergedInput,
      );
    });
  },

  async withdrawServiceSubmission(serviceId: string): Promise<ProviderService> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderService>(
        `/provider/services/${encodeURIComponent(serviceId)}/withdraw`,
        { method: "POST" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");

      const serviceIdx = store.services.findIndex((s) => s.id === serviceId);
      if (serviceIdx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service was not found.",
          ar: "الخدمة غير موجودة.",
        });
      }
      const currentService = store.services[serviceIdx]!;
      assertResourceOwnership(actor, currentService.ownerUserId);

      const revIdx = store.serviceRevisions.findIndex(
        (r) => r.id === currentService.currentRevisionId,
      );
      const currentRev = revIdx !== -1 ? store.serviceRevisions[revIdx]! : null;
      const hasPendingSubmission =
        currentService.status === "pending_review" ||
        currentRev?.moderationStatus === "pending_review";
      if (!hasPendingSubmission) {
        throw new DataLayerError("CONFLICT", {
          en: "Only pending review submissions can be withdrawn.",
          ar: "يمكن سحب الطلبات التي هي قيد المراجعة فقط.",
        });
      }

      const nextStatus =
        currentService.status === "published" ? "published" : "draft";
      assertServiceTransitionAllowed(
        actor.role,
        currentService.status,
        nextStatus,
      );

      const now = new Date().toISOString();
      if (currentRev && currentRev.moderationStatus === "pending_review") {
        store.serviceRevisions[revIdx] = {
          ...currentRev,
          moderationStatus: "draft",
        };
      }

      const pendingModIdx = store.serviceModerations.findIndex(
        (m) =>
          m.serviceId === currentService.id &&
          m.revisionId === currentService.currentRevisionId &&
          m.status === "pending_review",
      );
      if (pendingModIdx !== -1) {
        store.serviceModerations[pendingModIdx] = {
          ...store.serviceModerations[pendingModIdx]!,
          status: "unpublished",
          reviewedAt: now,
          reviewerNote: {
            en: "Submission withdrawn to draft by provider.",
            ar: "تم سحب طلب المراجعة إلى مسودة بواسطة مقدم الخدمة.",
          },
        };
      }

      const updatedService: ProviderService = {
        ...currentService,
        status: nextStatus,
        updatedAt: now,
      };
      store.services[serviceIdx] = updatedService;

      appendAudit(
        store,
        actor,
        "provider.service_withdrawn",
        "service",
        updatedService.id,
        {
          en: `Withdrew pending review submission for "${updatedService.title.en}"`,
          ar: `سحب طلب مراجعة خدمة "${updatedService.title.ar}"`,
        },
      );
      writeDemoStore(store);
      return updatedService;
    });
  },

  async unpublishService(serviceId: string): Promise<ProviderService> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderService>(
        `/provider/services/${encodeURIComponent(serviceId)}/unpublish`,
        { method: "POST" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");

      const serviceIdx = store.services.findIndex((s) => s.id === serviceId);
      if (serviceIdx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service was not found.",
          ar: "الخدمة غير موجودة.",
        });
      }
      const currentService = store.services[serviceIdx]!;
      assertResourceOwnership(actor, currentService.ownerUserId);

      assertServiceTransitionAllowed(
        actor.role,
        currentService.status,
        "unpublished",
      );

      const now = new Date().toISOString();
      const updatedService: ProviderService = {
        ...currentService,
        status: "unpublished",
        approvedRevisionId: undefined,
        updatedAt: now,
      };
      store.services[serviceIdx] = updatedService;

      const revIdx = store.serviceRevisions.findIndex(
        (r) => r.id === currentService.currentRevisionId,
      );
      if (revIdx !== -1) {
        const rev = store.serviceRevisions[revIdx]!;
        if (rev.moderationStatus !== "approved") {
          store.serviceRevisions[revIdx] = {
            ...rev,
            moderationStatus: "unpublished",
          };
        }
      }

      appendAudit(
        store,
        actor,
        "provider.service_unpublished",
        "service",
        updatedService.id,
        {
          en: `Unpublished service "${updatedService.title.en}"`,
          ar: `إلغاء نشر خدمة "${updatedService.title.ar}"`,
        },
      );
      writeDemoStore(store);
      return updatedService;
    });
  },

  async createService(input: CreateServiceInput): Promise<ProviderService> {
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "provider:write_own");

      const profile = store.providerProfiles.find(
        (p) => p.ownerUserId === actor.id,
      );
      if (!profile) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Workshop profile required before creating services.",
          ar: "مطلوب ملف مركز الصيانة قبل إضافة خدمات.",
        });
      }
      assertResourceOwnership(actor, profile.ownerUserId);

      if (
        input.publish &&
        store.platformSettings.requireCommercialRegForPublish &&
        profile.onboardingStatus !== "approved"
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "Workshops must be approved before publishing live services. Save as draft instead.",
          ar: "يجب اعتماد المركز أولاً قبل نشر الخدمات للعامة. يمكنك الحفظ كمسودة.",
        });
      }

      const now = new Date().toISOString();
      const serviceId = makeId("svc");
      const revisionId = makeId("rev");
      const title = { en: input.titleEn.trim(), ar: input.titleAr.trim() };
      const description = {
        en: input.descriptionEn.trim(),
        ar: input.descriptionAr.trim(),
      };

      const revision: ServiceRevision = {
        id: revisionId,
        serviceId,
        providerProfileId: profile.id,
        version: 1,
        titleSnapshot: title,
        priceEgpSnapshot: input.priceEgp,
        descriptionSnapshot: description,
        categoryIdSnapshot: input.categoryId,
        estimatedMinutesSnapshot: input.estimatedMinutes,
        governorateSnapshot: profile.governorate,
        addressSnapshot: profile.addressSummary,
        contactPhoneSnapshot: profile.contactPhone,
        whatsappNumberSnapshot: profile.whatsappNumber,
        moderationStatus: input.publish ? "approved" : "draft",
        changeNote: {
          en: input.publish ? "Created & published" : "Initial draft",
          ar: input.publish ? "إنشاء ونشر" : "مسودة أولية",
        },
        createdAt: now,
        createdByUserId: actor.id,
      };

      const service: ProviderService = {
        id: serviceId,
        providerProfileId: profile.id,
        ownerUserId: actor.id,
        categoryId: input.categoryId,
        title,
        description,
        priceEgp: input.priceEgp,
        estimatedMinutes: input.estimatedMinutes,
        status: input.publish ? "published" : "draft",
        currentRevisionId: revisionId,
        approvedRevisionId: input.publish ? revisionId : undefined,
        governorate: profile.governorate,
        addressSummary: profile.addressSummary,
        contactPhone: profile.contactPhone,
        whatsappNumber: profile.whatsappNumber,
        updatedAt: now,
      };

      store.services = [service, ...store.services];
      store.serviceRevisions = [revision, ...store.serviceRevisions];

      appendAudit(store, actor, "provider.service_created", "service", serviceId, {
        en: `Added service "${service.title.en}" (${service.status})`,
        ar: `إضافة خدمة "${service.title.ar}" (${service.status})`,
      });
      writeDemoStore(store);
      return service;
    });
  },
};

function buildAdminOverviewCounts(
  store: DemoStoreSchema,
): AdminOverviewCounts {
  const pendingApplications = store.providerApplications.filter(
    (a) => a.status === "submitted" || a.status === "under_review",
  ).length;
  const approvedApplications = store.providerApplications.filter(
    (a) => a.status === "approved",
  ).length;
  const rejectedApplications = store.providerApplications.filter(
    (a) => a.status === "rejected",
  ).length;

  const pendingServiceSubmissions = store.serviceModerations.filter(
    (m) => m.status === "pending_review",
  ).length;
  const publishedServices = store.services.filter(
    (s) => buildPublicServiceListing(store, s) !== null,
  ).length;
  const returnedOrDraftServices = store.services.filter(
    (s) =>
      s.status === "draft" ||
      s.status === "changes_requested" ||
      s.status === "unpublished",
  ).length;
  const suspendedServices = store.services.filter(
    (s) => s.status === "suspended",
  ).length;

  const activeProviders = store.providerProfiles.filter(
    (p) => !p.suspended && p.onboardingStatus === "approved",
  ).length;
  const suspendedProviders = store.providerProfiles.filter(
    (p) => Boolean(p.suspended),
  ).length;

  const activeUsers = store.users.filter((u) => u.active).length;
  const suspendedUsers = store.users.filter((u) => !u.active).length;

  const activeCategories = store.categories.filter((c) => c.active).length;
  const inactiveCategories = store.categories.filter((c) => !c.active).length;

  const activeKnowledgeEntries = store.dtcKnowledge.filter(
    (k) => k.active,
  ).length;
  const needsUpdateKnowledgeEntries = store.dtcKnowledge.filter(
    (k) => k.reviewStatus === "needs_update" || k.reviewStatus === "draft",
  ).length;

  return {
    pendingApplications,
    approvedApplications,
    rejectedApplications,
    pendingServiceSubmissions,
    publishedServices,
    returnedOrDraftServices,
    suspendedServices,
    activeProviders,
    suspendedProviders,
    activeUsers,
    suspendedUsers,
    activeCategories,
    inactiveCategories,
    activeKnowledgeEntries,
    needsUpdateKnowledgeEntries,
  };
}

function buildAdminProviderDirectoryItem(
  store: DemoStoreSchema,
  profile: ProviderProfile,
): AdminProviderDirectoryItem {
  const application =
    store.providerApplications.find(
      (a) => a.providerProfileId === profile.id,
    ) ?? null;
  const owner = store.users.find((u) => u.id === profile.ownerUserId);
  const ownedServices = store.services.filter(
    (s) => s.providerProfileId === profile.id,
  );
  const publishedServicesCount = ownedServices.filter(
    (s) => buildPublicServiceListing(store, s) !== null,
  ).length;
  const pendingSubmissionsCount = store.serviceModerations.filter(
    (m) =>
      m.providerProfileId === profile.id && m.status === "pending_review",
  ).length;

  return {
    profile,
    application,
    owner,
    totalServicesCount: ownedServices.length,
    publishedServicesCount,
    pendingSubmissionsCount,
  };
}

export const adminService = {
  async getOperationsWorkspace(): Promise<AdminWorkspaceData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminWorkspaceData>("/admin/workspace", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const applications = store.providerApplications.map((application) => {
        const profile = store.providerProfiles.find(
          (p) => p.id === application.providerProfileId,
        )!;
        const owner = store.users.find((u) => u.id === application.ownerUserId);
        return { application, profile, owner };
      });

      const providers = store.providerProfiles.map((profile) =>
        buildAdminProviderDirectoryItem(store, profile),
      );

      return {
        actor,
        applications,
        providers,
        services: store.services,
        serviceRevisions: store.serviceRevisions,
        serviceModerations: store.serviceModerations,
        categories: store.categories,
        users: store.users,
        dtcKnowledge: store.dtcKnowledge,
        platformSettings: store.platformSettings,
        auditEvents: store.auditEvents,
        totalScansCount: store.scans.length,
        totalServicesCount: store.services.length,
        overviewCounts: buildAdminOverviewCounts(store),
      };
    });
  },

  async getApplicationDetail(
    applicationId: string,
  ): Promise<AdminApplicationDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminApplicationDetailData>(
        `/admin/applications/${encodeURIComponent(applicationId)}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const application = store.providerApplications.find(
        (a) => a.id === applicationId,
      );
      if (!application) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Provider application was not found.",
          ar: "طلب مقدم الخدمة غير موجود.",
        });
      }
      const profile = store.providerProfiles.find(
        (p) => p.id === application.providerProfileId,
      );
      if (!profile) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Associated workshop profile was not found.",
          ar: "ملف المركز المرتبط غير موجود.",
        });
      }
      const owner = store.users.find((u) => u.id === application.ownerUserId);
      const primaryCategory = profile.primaryCategoryId
        ? (store.categories.find((c) => c.id === profile.primaryCategoryId) ??
          null)
        : null;
      const relatedAuditEvents = store.auditEvents.filter(
        (evt) =>
          evt.targetId === application.id || evt.targetId === profile.id,
      );

      return {
        actor,
        application,
        profile,
        owner,
        primaryCategory,
        relatedAuditEvents,
      };
    });
  },

  async reviewApplication(
    applicationId: string,
    nextStatus: OnboardingStatus,
    note: string,
    options?: { expectedUpdatedAt?: string },
  ): Promise<ProviderApplication> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderApplication>(
        `/admin/applications/${encodeURIComponent(applicationId)}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            nextStatus,
            note,
            ...(options?.expectedUpdatedAt
              ? { expectedUpdatedAt: options.expectedUpdatedAt }
              : {}),
          }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:moderate_applications");

      const appIndex = store.providerApplications.findIndex(
        (a) => a.id === applicationId,
      );
      if (appIndex === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Workshop application not found.",
          ar: "طلب المركز غير موجود.",
        });
      }

      const currentApp = store.providerApplications[appIndex]!;
      if (
        options?.expectedUpdatedAt &&
        currentApp.updatedAt !== options.expectedUpdatedAt
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "This application was already updated. Refresh before taking another action.",
          ar: "تم تحديث هذا الطلب بالفعل. يرجى التحديث قبل تنفيذ إجراء آخر.",
        });
      }

      if (currentApp.status === nextStatus) {
        throw new DataLayerError("CONFLICT", {
          en: `Application is already in "${nextStatus}" status.`,
          ar: `الطلب بالفعل في حالة "${nextStatus}".`,
        });
      }

      if (!canTransitionOnboardingStatus(currentApp.status, nextStatus, actor.role)) {
        throw new DataLayerError("CONFLICT", {
          en: `Invalid transition from "${currentApp.status}" to "${nextStatus}".`,
          ar: `انتقال غير مسموح من "${currentApp.status}" إلى "${nextStatus}".`,
        });
      }

      const trimmedNote = note.trim();
      if (nextStatus === "rejected" && !trimmedNote) {
        throw new DataLayerError("VALIDATION", {
          en: "Reviewer feedback is required when requesting changes on an application.",
          ar: "ملاحظة المراجع مطلوبة عند طلب تعديلات على الطلب.",
        });
      }

      const now = new Date().toISOString();
      const updatedApp: ProviderApplication = {
        ...currentApp,
        status: nextStatus,
        reviewerNote: trimmedNote
          ? { en: trimmedNote, ar: trimmedNote }
          : currentApp.reviewerNote,
        updatedAt: now,
      };
      store.providerApplications[appIndex] = updatedApp;

      const profileIndex = store.providerProfiles.findIndex(
        (p) => p.id === currentApp.providerProfileId,
      );
      if (profileIndex !== -1) {
        store.providerProfiles[profileIndex] = {
          ...store.providerProfiles[profileIndex]!,
          onboardingStatus: nextStatus,
          updatedAt: now,
        };
      }

      appendAudit(
        store,
        actor,
        `admin.application_${nextStatus}`,
        "provider_application",
        updatedApp.id,
        {
          en: `Updated application ${updatedApp.commercialRegRef} from ${currentApp.status} to ${nextStatus}`,
          ar: `تحديث حالة الطلب ${updatedApp.commercialRegRef} من ${currentApp.status} إلى ${nextStatus}`,
        },
        {
          outcome: nextStatus,
          reason: trimmedNote || undefined,
          previousValue: currentApp.status,
          nextValue: nextStatus,
        },
      );
      writeDemoStore(store);
      return updatedApp;
    });
  },

  async listProviders(): Promise<{
    actor: DemoUser;
    providers: AdminProviderDirectoryItem[];
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        actor: DemoUser;
        providers: AdminProviderDirectoryItem[];
      }>("/admin/providers", { method: "GET", cache: "no-store" });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      return {
        actor,
        providers: store.providerProfiles.map((profile) =>
          buildAdminProviderDirectoryItem(store, profile),
        ),
      };
    });
  },

  async getProviderDetail(
    providerProfileId: string,
  ): Promise<AdminProviderDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminProviderDetailData>(
        `/admin/providers/${encodeURIComponent(providerProfileId)}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const profile = store.providerProfiles.find(
        (p) => p.id === providerProfileId,
      );
      if (!profile) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Provider profile was not found.",
          ar: "ملف مقدم الخدمة غير موجود.",
        });
      }
      const application =
        store.providerApplications.find(
          (a) => a.providerProfileId === profile.id,
        ) ?? null;
      const owner = store.users.find((u) => u.id === profile.ownerUserId);
      const services = store.services.filter(
        (s) => s.providerProfileId === profile.id,
      );
      const revisions = store.serviceRevisions.filter(
        (r) => r.providerProfileId === profile.id,
      );
      const moderations = store.serviceModerations.filter(
        (m) => m.providerProfileId === profile.id,
      );
      const targetIds = new Set([
        profile.id,
        application?.id ?? "",
        ...services.map((s) => s.id),
        ...moderations.map((m) => m.id),
      ]);
      const relatedAuditEvents = store.auditEvents.filter((evt) =>
        targetIds.has(evt.targetId),
      );

      return {
        actor,
        profile,
        application,
        owner,
        services,
        revisions,
        moderations,
        categories: store.categories,
        relatedAuditEvents,
      };
    });
  },

  async setProviderSuspension(
    providerProfileId: string,
    suspend: boolean,
    reason: string,
    options?: { expectedUpdatedAt?: string },
  ): Promise<ProviderProfile> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderProfile>(
        `/admin/providers/${encodeURIComponent(providerProfileId)}/suspension`,
        {
          method: "POST",
          body: JSON.stringify({
            suspended: suspend,
            reason,
            ...(options?.expectedUpdatedAt
              ? { expectedUpdatedAt: options.expectedUpdatedAt }
              : {}),
          }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:moderate_applications");

      const idx = store.providerProfiles.findIndex(
        (p) => p.id === providerProfileId,
      );
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Provider profile was not found.",
          ar: "ملف مقدم الخدمة غير موجود.",
        });
      }
      const current = store.providerProfiles[idx]!;
      if (
        options?.expectedUpdatedAt &&
        current.updatedAt !== options.expectedUpdatedAt
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "Provider profile changed before this action completed. Please refresh.",
          ar: "تغير ملف مقدم الخدمة قبل إتمام الإجراء. يرجى التحديث.",
        });
      }

      const isCurrentlySuspended = Boolean(current.suspended);
      if (suspend === isCurrentlySuspended) {
        throw new DataLayerError("CONFLICT", {
          en: suspend
            ? "Provider is already suspended."
            : "Provider is already active.",
          ar: suspend
            ? "مقدم الخدمة موقوف بالفعل."
            : "مقدم الخدمة نشط بالفعل.",
        });
      }

      const trimmedReason = reason.trim();
      if (suspend && !trimmedReason) {
        throw new DataLayerError("VALIDATION", {
          en: "A suspension reason is required.",
          ar: "يرجى إدخال سبب إيقاف مقدم الخدمة.",
        });
      }

      const now = new Date().toISOString();
      const updated: ProviderProfile = {
        ...current,
        suspended: suspend,
        suspendedAt: suspend ? now : undefined,
        suspendedByUserId: suspend ? actor.id : undefined,
        suspendedReason: suspend
          ? { en: trimmedReason, ar: trimmedReason }
          : undefined,
        updatedAt: now,
      };
      store.providerProfiles[idx] = updated;

      appendAudit(
        store,
        actor,
        suspend ? "admin.provider_suspended" : "admin.provider_reactivated",
        "provider_profile",
        updated.id,
        {
          en: suspend
            ? `Suspended provider "${updated.workshopName.en}" (hidden from directory)`
            : `Reactivated provider "${updated.workshopName.en}" (restoring previously approved listings only)`,
          ar: suspend
            ? `إيقاف مركز "${updated.workshopName.ar}" وإخفاء عروضه من الدليل`
            : `إعادة تفعيل مركز "${updated.workshopName.ar}" وإظهار خدماته المعتمدة فقط`,
        },
        {
          outcome: suspend ? "suspended" : "active",
          reason: trimmedReason || undefined,
          previousValue: isCurrentlySuspended ? "suspended" : "active",
          nextValue: suspend ? "suspended" : "active",
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async getServiceModerationDetail(
    serviceId: string,
  ): Promise<AdminServiceModerationDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminServiceModerationDetailData>(
        `/admin/services/${encodeURIComponent(serviceId)}/moderation`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const service = store.services.find((s) => s.id === serviceId);
      if (!service) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        });
      }
      const providerProfile =
        store.providerProfiles.find(
          (p) => p.id === service.providerProfileId,
        ) ?? null;
      const owner = store.users.find((u) => u.id === service.ownerUserId);
      const revisions = store.serviceRevisions
        .filter((r) => r.serviceId === service.id)
        .sort((a, b) => b.version - a.version);
      const currentRevision =
        revisions.find((r) => r.id === service.currentRevisionId) ??
        revisions[0] ??
        null;
      const approvedRevision = service.approvedRevisionId
        ? (revisions.find((r) => r.id === service.approvedRevisionId) ?? null)
        : null;
      const moderations = store.serviceModerations
        .filter((m) => m.serviceId === service.id)
        .sort((a, b) => b.submittedAt.localeCompare(a.submittedAt));
      const activeModeration =
        moderations.find((m) => m.revisionId === currentRevision?.id) ??
        moderations[0] ??
        null;
      const categoryId =
        currentRevision?.categoryIdSnapshot ?? service.categoryId;
      const category =
        store.categories.find((c) => c.id === categoryId) ?? null;
      const relatedIds = new Set([
        service.id,
        ...moderations.map((m) => m.id),
      ]);
      const relatedAuditEvents = store.auditEvents.filter((evt) =>
        relatedIds.has(evt.targetId),
      );

      return {
        actor,
        service,
        providerProfile,
        owner,
        category,
        approvedRevision,
        currentRevision,
        revisions,
        moderations,
        activeModeration,
        relatedAuditEvents,
        directoryShowContactButtons:
          store.platformSettings.directoryShowContactButtons ?? true,
      };
    });
  },

  async withdrawPublishedService(
    serviceId: string,
    reason: string,
    options?: { mode?: "unpublished" | "suspended"; expectedUpdatedAt?: string },
  ): Promise<ProviderService> {
    if (isApiMode()) {
      return veyroHttpRequest<ProviderService>(
        `/admin/services/${encodeURIComponent(serviceId)}/withdraw`,
        {
          method: "POST",
          body: JSON.stringify({
            reason,
            ...(options?.mode ? { mode: options.mode } : {}),
            ...(options?.expectedUpdatedAt
              ? { expectedUpdatedAt: options.expectedUpdatedAt }
              : {}),
          }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:moderate_applications");

      const serviceIdx = store.services.findIndex((s) => s.id === serviceId);
      if (serviceIdx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Service record was not found.",
          ar: "سجل الخدمة غير موجود.",
        });
      }
      const currentService = store.services[serviceIdx]!;
      if (
        options?.expectedUpdatedAt &&
        currentService.updatedAt !== options.expectedUpdatedAt
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "Service changed before withdrawal completed. Refresh and try again.",
          ar: "تم تحديث الخدمة قبل إتمام السحب. يرجى التحديث والمحاولة مجدداً.",
        });
      }
      if (currentService.status !== "published") {
        throw new DataLayerError("CONFLICT", {
          en: "Only published services can be withdrawn from the public catalog.",
          ar: "يمكن سحب الخدمات المنشورة فقط من الدليل العام.",
        });
      }

      const trimmedReason = reason.trim();
      if (!trimmedReason) {
        throw new DataLayerError("VALIDATION", {
          en: "A reason is required when withdrawing a published service.",
          ar: "يرجى ذكر سبب سحب الخدمة المنشورة.",
        });
      }

      const mode = options?.mode ?? "unpublished";
      const now = new Date().toISOString();
      const noteLoc: LocalizedText = { en: trimmedReason, ar: trimmedReason };

      const updatedService: ProviderService = {
        ...currentService,
        status: mode,
        approvedRevisionId: undefined,
        moderationNote: noteLoc,
        lastReviewedAt: now,
        updatedAt: now,
      };
      store.services[serviceIdx] = updatedService;

      const latestRevIdx = store.serviceRevisions.findIndex(
        (r) => r.id === currentService.currentRevisionId,
      );
      if (latestRevIdx !== -1) {
        store.serviceRevisions[latestRevIdx] = {
          ...store.serviceRevisions[latestRevIdx]!,
          moderationStatus: mode,
          reviewerNote: noteLoc,
          reviewedAt: now,
          reviewedByUserId: actor.id,
        };
      }

      const matchingModIdx = store.serviceModerations.findIndex(
        (m) => m.revisionId === currentService.currentRevisionId,
      );
      if (matchingModIdx !== -1) {
        store.serviceModerations[matchingModIdx] = {
          ...store.serviceModerations[matchingModIdx]!,
          status: mode,
          reviewerNote: noteLoc,
          reviewedAt: now,
          reviewedByUserId: actor.id,
        };
      } else {
        const revVersion =
          latestRevIdx !== -1
            ? store.serviceRevisions[latestRevIdx]!.version
            : 1;
        store.serviceModerations = [
          {
            id: makeId("mod"),
            serviceId: currentService.id,
            revisionId: currentService.currentRevisionId,
            providerProfileId: currentService.providerProfileId,
            ownerUserId: currentService.ownerUserId,
            status: mode,
            snapshotVersion: revVersion,
            submittedAt: currentService.lastSubmittedAt ?? now,
            submittedByUserId: currentService.ownerUserId,
            reviewedAt: now,
            reviewedByUserId: actor.id,
            reviewerNote: noteLoc,
          },
          ...store.serviceModerations,
        ];
      }

      appendAudit(
        store,
        actor,
        mode === "suspended"
          ? "admin.service_suspended"
          : "admin.service_withdrawn",
        "service",
        updatedService.id,
        {
          en: `Withdrew published service "${updatedService.title.en}" (${mode})`,
          ar: `سحب الخدمة المنشورة "${updatedService.title.ar}" (${mode})`,
        },
        {
          outcome: mode,
          reason: trimmedReason,
          previousValue: currentService.status,
          nextValue: mode,
        },
      );
      writeDemoStore(store);
      return updatedService;
    });
  },

  async listUsersDirectory(): Promise<{
    actor: DemoUser;
    users: AdminUserDirectoryItem[];
    activeOwnersCount: number;
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        actor: DemoUser;
        users: AdminUserDirectoryItem[];
        activeOwnersCount: number;
      }>("/admin/users", { method: "GET", cache: "no-store" });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const activeOwnersCount = store.users.filter(
        (u) => u.role === "owner" && u.active,
      ).length;

      const users: AdminUserDirectoryItem[] = store.users.map((user) => {
        const providerProfile = user.providerProfileId
          ? (store.providerProfiles.find(
              (p) => p.id === user.providerProfileId,
            ) ?? null)
          : null;
        const lastAudit = store.auditEvents.find(
          (evt) => evt.actorUserId === user.id || evt.targetId === user.id,
        );
        return {
          user,
          providerProfile,
          lastAuditAt: lastAudit?.createdAt,
        };
      });

      return { actor, users, activeOwnersCount };
    });
  },

  async getUserDetail(userId: string): Promise<AdminUserDetailData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminUserDetailData>(
        `/admin/users/${encodeURIComponent(userId)}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const user = store.users.find((u) => u.id === userId);
      if (!user) {
        throw new DataLayerError("NOT_FOUND", {
          en: "User account was not found.",
          ar: "حساب المستخدم غير موجود.",
        });
      }
      const providerProfile = user.providerProfileId
        ? (store.providerProfiles.find(
            (p) => p.id === user.providerProfileId,
          ) ?? null)
        : null;
      const providerApplication = providerProfile
        ? (store.providerApplications.find(
            (a) => a.providerProfileId === providerProfile.id,
          ) ?? null)
        : null;
      const activeOwnersCount = store.users.filter(
        (u) => u.role === "owner" && u.active,
      ).length;
      const relatedAuditEvents = store.auditEvents.filter(
        (evt) =>
          (evt.targetType === "user_role" || evt.targetType === "user_status") &&
          evt.targetId === user.id,
      );

      return {
        actor,
        user,
        providerProfile,
        providerApplication,
        activeOwnersCount,
        relatedAuditEvents,
      };
    });
  },

  async setUserActiveStatus(
    userId: string,
    active: boolean,
    reason: string,
  ): Promise<DemoUser> {
    if (isApiMode()) {
      return veyroHttpRequest<DemoUser>(
        `/admin/users/${encodeURIComponent(userId)}/status`,
        {
          method: "POST",
          body: JSON.stringify({ active, reason }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);

      const idx = store.users.findIndex((u) => u.id === userId);
      if (idx === -1) {
        assertActorPermission(actor, "admin:read_ops");
        throw new DataLayerError("NOT_FOUND", {
          en: "User account was not found.",
          ar: "حساب المستخدم غير موجود.",
        });
      }

      const target = store.users[idx]!;
      assertCanManageUserStatus(actor, target, store.users, active);

      if (target.active === active) {
        throw new DataLayerError("CONFLICT", {
          en: active
            ? "Account is already active."
            : "Account is already suspended.",
          ar: active ? "الحساب نشط بالفعل." : "الحساب موقوف بالفعل.",
        });
      }

      const trimmedReason = reason.trim();
      if (!active && !trimmedReason) {
        throw new DataLayerError("VALIDATION", {
          en: "A suspension reason is required.",
          ar: "يرجى إدخال سبب إيقاف الحساب.",
        });
      }

      const now = new Date().toISOString();
      const updated: DemoUser = {
        ...target,
        active,
        suspendedAt: active ? undefined : now,
        suspendedReason: active
          ? undefined
          : { en: trimmedReason, ar: trimmedReason },
      };
      store.users[idx] = updated;

      appendAudit(
        store,
        actor,
        active ? "admin.user_reactivated" : "admin.user_suspended",
        "user_status",
        updated.id,
        {
          en: active
            ? `Reactivated account ${updated.displayName.en} (${updated.role})`
            : `Suspended account ${updated.displayName.en} (${updated.role})`,
          ar: active
            ? `إعادة تفعيل حساب ${updated.displayName.ar} (${updated.role})`
            : `إيقاف حساب ${updated.displayName.ar} (${updated.role})`,
        },
        {
          outcome: active ? "active" : "suspended",
          reason: trimmedReason || undefined,
          previousValue: target.active ? "active" : "suspended",
          nextValue: active ? "active" : "suspended",
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async createCategory(
    input: CategoryMutationInput,
  ): Promise<ServiceCategory> {
    if (isApiMode()) {
      return veyroHttpRequest<ServiceCategory>("/admin/categories", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const nameEn = assertNonEmptyText(
        input.nameEn,
        "Category name (English)",
        "اسم التصنيف (بالإنجليزية)",
      );
      const nameAr = assertNonEmptyText(
        input.nameAr,
        "Category name (Arabic)",
        "اسم التصنيف (بالعربية)",
      );
      const descriptionEn = assertNonEmptyText(
        input.descriptionEn,
        "Description (English)",
        "الوصف (بالإنجليزية)",
      );
      const descriptionAr = assertNonEmptyText(
        input.descriptionAr,
        "Description (Arabic)",
        "الوصف (بالعربية)",
      );
      const slug = assertNonEmptyText(
        input.slug,
        "Category slug",
        "المعرف النصي للتصنيف",
      ).toLowerCase();

      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new DataLayerError("VALIDATION", {
          en: "Slug must use lowercase letters, numbers, and hyphens only (e.g. brake-systems).",
          ar: "يجب أن يتكون المعرف النصي من أحرف إنجليزية صغيرة وأرقام وشرطات فقط.",
        });
      }

      const duplicate = store.categories.find(
        (c) =>
          c.slug.toLowerCase() === slug ||
          c.name.en.trim().toLowerCase() === nameEn.toLowerCase() ||
          c.name.ar.trim() === nameAr,
      );
      if (duplicate) {
        throw new DataLayerError("CONFLICT", {
          en: "A category with the same slug or name already exists.",
          ar: "يوجد تصنيف آخر بنفس الاسم أو المعرف النصي.",
        });
      }

      const created: ServiceCategory = {
        id: makeId("cat"),
        slug,
        name: { en: nameEn, ar: nameAr },
        description: { en: descriptionEn, ar: descriptionAr },
        active: input.active ?? true,
      };
      store.categories = [...store.categories, created];

      appendAudit(
        store,
        actor,
        "admin.category_created",
        "category",
        created.id,
        {
          en: `Created service category "${created.name.en}" (${created.slug})`,
          ar: `إنشاء تصنيف خدمة "${created.name.ar}" (${created.slug})`,
        },
        {
          outcome: created.active ? "active" : "paused",
          nextValue: created.slug,
        },
      );
      writeDemoStore(store);
      return created;
    });
  },

  async updateCategory(
    categoryId: string,
    input: CategoryMutationInput,
  ): Promise<ServiceCategory> {
    if (isApiMode()) {
      return veyroHttpRequest<ServiceCategory>(
        `/admin/categories/${encodeURIComponent(categoryId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const idx = store.categories.findIndex((c) => c.id === categoryId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Category not found.",
          ar: "التصنيف غير موجود.",
        });
      }
      const current = store.categories[idx]!;

      const nameEn = assertNonEmptyText(
        input.nameEn,
        "Category name (English)",
        "اسم التصنيف (بالإنجليزية)",
      );
      const nameAr = assertNonEmptyText(
        input.nameAr,
        "Category name (Arabic)",
        "اسم التصنيف (بالعربية)",
      );
      const descriptionEn = assertNonEmptyText(
        input.descriptionEn,
        "Description (English)",
        "الوصف (بالإنجليزية)",
      );
      const descriptionAr = assertNonEmptyText(
        input.descriptionAr,
        "Description (Arabic)",
        "الوصف (بالعربية)",
      );
      const slug = assertNonEmptyText(
        input.slug,
        "Category slug",
        "المعرف النصي للتصنيف",
      ).toLowerCase();

      if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
        throw new DataLayerError("VALIDATION", {
          en: "Slug must use lowercase letters, numbers, and hyphens only.",
          ar: "يجب أن يتكون المعرف النصي من أحرف إنجليزية صغيرة وأرقام وشرطات فقط.",
        });
      }

      const duplicate = store.categories.find(
        (c) =>
          c.id !== categoryId &&
          (c.slug.toLowerCase() === slug ||
            c.name.en.trim().toLowerCase() === nameEn.toLowerCase() ||
            c.name.ar.trim() === nameAr),
      );
      if (duplicate) {
        throw new DataLayerError("CONFLICT", {
          en: "Another category already uses that slug or name.",
          ar: "يوجد تصنيف آخر يستخدم نفس الاسم أو المعرف النصي.",
        });
      }

      const updated: ServiceCategory = {
        ...current,
        slug,
        name: { en: nameEn, ar: nameAr },
        description: { en: descriptionEn, ar: descriptionAr },
        active: input.active ?? current.active,
      };
      store.categories[idx] = updated;

      appendAudit(
        store,
        actor,
        "admin.category_updated",
        "category",
        updated.id,
        {
          en: `Updated service category "${updated.name.en}"`,
          ar: `تحديث تصنيف الخدمة "${updated.name.ar}"`,
        },
        {
          outcome: updated.active ? "active" : "paused",
          previousValue: current.name.en,
          nextValue: updated.name.en,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async getCategoryImpact(categoryId: string): Promise<AdminCategoryImpact> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminCategoryImpact>(
        `/admin/categories/${encodeURIComponent(categoryId)}/impact`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      const category = store.categories.find((c) => c.id === categoryId);
      if (!category) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Category not found.",
          ar: "التصنيف غير موجود.",
        });
      }

      const matching = store.services.filter((s) => s.categoryId === categoryId);
      const publishedServicesCount = matching.filter(
        (s) => s.status === "published" && Boolean(s.approvedRevisionId),
      ).length;

      return {
        category,
        totalServicesCount: matching.length,
        publishedServicesCount,
        affectedServices: matching.slice(0, 6).map((s) => ({
          id: s.id,
          title: s.title,
          status: s.status,
        })),
      };
    });
  },

  async toggleCategoryActive(categoryId: string): Promise<ServiceCategory> {
    if (isApiMode()) {
      return veyroHttpRequest<ServiceCategory>(
        `/admin/categories/${encodeURIComponent(categoryId)}/toggle`,
        { method: "POST" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const idx = store.categories.findIndex((c) => c.id === categoryId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Category not found.",
          ar: "التصنيف غير موجود.",
        });
      }

      const current = store.categories[idx]!;
      const updated: ServiceCategory = {
        ...current,
        active: !current.active,
      };
      store.categories[idx] = updated;

      const publishedCount = store.services.filter(
        (s) =>
          s.categoryId === updated.id &&
          s.status === "published" &&
          Boolean(s.approvedRevisionId),
      ).length;

      appendAudit(
        store,
        actor,
        "admin.category_toggled",
        "category",
        updated.id,
        {
          en: `${updated.active ? "Enabled" : "Disabled"} category "${updated.name.en}" (${publishedCount} approved services affected)`,
          ar: `${updated.active ? "تفعيل" : "تعطيل"} تصنيف "${updated.name.ar}" (${publishedCount} خدمة منشورة متأثرة)`,
        },
        {
          outcome: updated.active ? "active" : "paused",
          previousValue: current.active ? "active" : "paused",
          nextValue: updated.active ? "active" : "paused",
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async listDtcKnowledge(): Promise<{
    actor: DemoUser;
    entries: DiagnosticKnowledgeEntry[];
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        actor: DemoUser;
        entries: DiagnosticKnowledgeEntry[];
      }>("/admin/dtc-knowledge", { method: "GET", cache: "no-store" });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      return {
        actor,
        entries: [...store.dtcKnowledge].sort((a, b) =>
          a.code.localeCompare(b.code),
        ),
      };
    });
  },

  async createDtcKnowledgeEntry(
    input: DtcKnowledgeMutationInput,
  ): Promise<DiagnosticKnowledgeEntry> {
    if (isApiMode()) {
      return veyroHttpRequest<DiagnosticKnowledgeEntry>(
        "/admin/dtc-knowledge",
        {
          method: "POST",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const code = assertNonEmptyText(
        input.code,
        "DTC code",
        "كود العطل",
      ).toUpperCase();
      if (!/^[PCBU][0-9A-F]{4}$/.test(code)) {
        throw new DataLayerError("VALIDATION", {
          en: "DTC code must match standard 5-character OBD-II format (e.g. P0300, C0121, U0100).",
          ar: "يجب أن يطابق كود العطل صيغة OBD-II القياسية من ٥ خانات (مثل P0300 أو U0100).",
        });
      }

      if (store.dtcKnowledge.some((item) => item.code === code)) {
        throw new DataLayerError("CONFLICT", {
          en: `DTC code "${code}" already exists in the demo knowledge base.`,
          ar: `كود العطل "${code}" موجود بالفعل في قاعدة المعرفة التجريبية.`,
        });
      }

      const systemEn = assertNonEmptyText(
        input.systemEn,
        "System (English)",
        "المنظومة (بالإنجليزية)",
      );
      const systemAr = assertNonEmptyText(
        input.systemAr,
        "System (Arabic)",
        "المنظومة (بالعربية)",
      );
      const descriptionEn = assertNonEmptyText(
        input.descriptionEn,
        "Description (English)",
        "الوصف (بالإنجليزية)",
      );
      const descriptionAr = assertNonEmptyText(
        input.descriptionAr,
        "Description (Arabic)",
        "الوصف (بالعربية)",
      );
      const sampleExplanationEn = assertNonEmptyText(
        input.sampleExplanationEn,
        "Sample explanation (English)",
        "الشرح التجريبي (بالإنجليزية)",
      );
      const sampleExplanationAr = assertNonEmptyText(
        input.sampleExplanationAr,
        "Sample explanation (Arabic)",
        "الشرح التجريبي (بالعربية)",
      );

      const now = new Date().toISOString();
      const entry: DiagnosticKnowledgeEntry = {
        id: makeId("dtc"),
        code,
        system: { en: systemEn, ar: systemAr },
        description: { en: descriptionEn, ar: descriptionAr },
        defaultSeverity: input.defaultSeverity,
        sampleExplanation: {
          en: sampleExplanationEn,
          ar: sampleExplanationAr,
        },
        reviewStatus: input.reviewStatus,
        active: input.active,
        reviewerNote: input.reviewerNote?.trim() || undefined,
        updatedAt: now,
        updatedByUserId: actor.id,
      };
      store.dtcKnowledge = [entry, ...store.dtcKnowledge];

      appendAudit(
        store,
        actor,
        "admin.dtc_knowledge_created",
        "dtc_knowledge",
        entry.id,
        {
          en: `Added sample DTC knowledge entry ${entry.code} (${entry.reviewStatus})`,
          ar: `إضافة تعريف كود العطل التجريبي ${entry.code} (${entry.reviewStatus})`,
        },
        {
          outcome: entry.reviewStatus,
          nextValue: entry.code,
        },
      );
      writeDemoStore(store);
      return entry;
    });
  },

  async updateDtcKnowledgeEntry(
    entryId: string,
    input: DtcKnowledgeMutationInput,
  ): Promise<DiagnosticKnowledgeEntry> {
    if (isApiMode()) {
      return veyroHttpRequest<DiagnosticKnowledgeEntry>(
        `/admin/dtc-knowledge/${encodeURIComponent(entryId)}`,
        {
          method: "PATCH",
          body: JSON.stringify(input),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const idx = store.dtcKnowledge.findIndex((item) => item.id === entryId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "DTC knowledge entry was not found.",
          ar: "تعريف كود العطل غير موجود.",
        });
      }
      const current = store.dtcKnowledge[idx]!;
      const code = assertNonEmptyText(
        input.code,
        "DTC code",
        "كود العطل",
      ).toUpperCase();
      if (!/^[PCBU][0-9A-F]{4}$/.test(code)) {
        throw new DataLayerError("VALIDATION", {
          en: "DTC code must match standard 5-character OBD-II format (e.g. P0300).",
          ar: "يجب أن يطابق كود العطل صيغة OBD-II القياسية من ٥ خانات.",
        });
      }

      if (
        store.dtcKnowledge.some(
          (item) => item.id !== entryId && item.code === code,
        )
      ) {
        throw new DataLayerError("CONFLICT", {
          en: `Another knowledge entry already uses code "${code}".`,
          ar: `يوجد سجل آخر يستخدم كود العطل "${code}".`,
        });
      }

      const systemEn = assertNonEmptyText(
        input.systemEn,
        "System (English)",
        "المنظومة (بالإنجليزية)",
      );
      const systemAr = assertNonEmptyText(
        input.systemAr,
        "System (Arabic)",
        "المنظومة (بالعربية)",
      );
      const descriptionEn = assertNonEmptyText(
        input.descriptionEn,
        "Description (English)",
        "الوصف (بالإنجليزية)",
      );
      const descriptionAr = assertNonEmptyText(
        input.descriptionAr,
        "Description (Arabic)",
        "الوصف (بالعربية)",
      );
      const sampleExplanationEn = assertNonEmptyText(
        input.sampleExplanationEn,
        "Sample explanation (English)",
        "الشرح التجريبي (بالإنجليزية)",
      );
      const sampleExplanationAr = assertNonEmptyText(
        input.sampleExplanationAr,
        "Sample explanation (Arabic)",
        "الشرح التجريبي (بالعربية)",
      );

      const now = new Date().toISOString();
      const updated: DiagnosticKnowledgeEntry = {
        ...current,
        code,
        system: { en: systemEn, ar: systemAr },
        description: { en: descriptionEn, ar: descriptionAr },
        defaultSeverity: input.defaultSeverity,
        sampleExplanation: {
          en: sampleExplanationEn,
          ar: sampleExplanationAr,
        },
        reviewStatus: input.reviewStatus,
        active: input.active,
        reviewerNote: input.reviewerNote?.trim() || undefined,
        updatedAt: now,
        updatedByUserId: actor.id,
      };
      store.dtcKnowledge[idx] = updated;

      appendAudit(
        store,
        actor,
        "admin.dtc_knowledge_updated",
        "dtc_knowledge",
        updated.id,
        {
          en: `Updated sample DTC entry ${updated.code} (${updated.reviewStatus})`,
          ar: `تحديث تعريف كود العطل التجريبي ${updated.code} (${updated.reviewStatus})`,
        },
        {
          outcome: updated.reviewStatus,
          previousValue: current.reviewStatus,
          nextValue: updated.reviewStatus,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async toggleDtcKnowledgeActive(
    entryId: string,
  ): Promise<DiagnosticKnowledgeEntry> {
    if (isApiMode()) {
      return veyroHttpRequest<DiagnosticKnowledgeEntry>(
        `/admin/dtc-knowledge/${encodeURIComponent(entryId)}/toggle`,
        { method: "POST" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      const idx = store.dtcKnowledge.findIndex((item) => item.id === entryId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "DTC knowledge entry was not found.",
          ar: "تعريف كود العطل غير موجود.",
        });
      }
      const current = store.dtcKnowledge[idx]!;
      const now = new Date().toISOString();
      const updated: DiagnosticKnowledgeEntry = {
        ...current,
        active: !current.active,
        updatedAt: now,
        updatedByUserId: actor.id,
      };
      store.dtcKnowledge[idx] = updated;

      appendAudit(
        store,
        actor,
        "admin.dtc_knowledge_toggled",
        "dtc_knowledge",
        updated.id,
        {
          en: `${updated.active ? "Enabled" : "Disabled"} sample DTC entry ${updated.code}`,
          ar: `${updated.active ? "تفعيل" : "تعطيل"} تعريف كود العطل التجريبي ${updated.code}`,
        },
        {
          outcome: updated.active ? "active" : "disabled",
          previousValue: current.active ? "active" : "disabled",
          nextValue: updated.active ? "active" : "disabled",
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async getAdminSettingsWorkspace(): Promise<AdminSettingsWorkspaceData> {
    if (isApiMode()) {
      return veyroHttpRequest<AdminSettingsWorkspaceData>("/admin/settings", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:read_ops");

      return {
        actor,
        platformSettings: store.platformSettings,
        canEditOwnerSettings: actor.role === "owner",
      };
    });
  },

  async updateOperationalSettings(
    patch: OperationalSettingsPatch,
  ): Promise<PlatformSettings> {
    if (isApiMode()) {
      return veyroHttpRequest<PlatformSettings>(
        "/admin/settings/operational",
        {
          method: "PATCH",
          body: JSON.stringify(patch),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:manage_categories");

      if (
        !Number.isInteger(patch.directoryPageSize) ||
        patch.directoryPageSize < 4 ||
        patch.directoryPageSize > 24
      ) {
        throw new DataLayerError("VALIDATION", {
          en: "Directory page size must be a whole number between 4 and 24.",
          ar: "يجب أن يكون عدد العناصر بالصفحة رقماً صحيحاً بين ٤ و ٢٤.",
        });
      }

      const prevPageSize = store.platformSettings.directoryPageSize ?? 8;
      const updated: PlatformSettings = {
        ...store.platformSettings,
        directoryPageSize: patch.directoryPageSize,
        directoryShowContactButtons: patch.directoryShowContactButtons,
        updatedByUserId: actor.id,
        updatedAt: new Date().toISOString(),
      };
      store.platformSettings = updated;

      appendAudit(
        store,
        actor,
        "admin.operational_settings_updated",
        "platform_settings",
        updated.id,
        {
          en: `Updated directory display settings (pageSize=${patch.directoryPageSize}, showContacts=${patch.directoryShowContactButtons})`,
          ar: `تحديث إعدادات عرض الدليل (حجم الصفحة=${patch.directoryPageSize}، إظهار التواصل=${patch.directoryShowContactButtons ? "نعم" : "لا"})`,
        },
        {
          outcome: "saved",
          previousValue: String(prevPageSize),
          nextValue: String(patch.directoryPageSize),
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async listAuditEvents(): Promise<{
    actor: DemoUser;
    auditEvents: AuditEvent[];
    users: DemoUser[];
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        actor: DemoUser;
        auditEvents: AuditEvent[];
        users: DemoUser[];
      }>("/admin/audit-events", { method: "GET", cache: "no-store" });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:view_audit");

      return {
        actor,
        auditEvents: store.auditEvents,
        users: store.users,
      };
    });
  },

  async getOwnerGovernanceWorkspace(): Promise<OwnerGovernanceData> {
    if (isApiMode()) {
      return veyroHttpRequest<OwnerGovernanceData>(
        "/admin/owner/governance",
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "owner:manage_roles");
      assertActorPermission(actor, "owner:manage_settings");

      return {
        actor,
        users: store.users,
        platformSettings: store.platformSettings,
        auditEvents: store.auditEvents,
      };
    });
  },

  async updatePrivilegedRole(
    targetUserId: string,
    nextRole: VeyroRole,
  ): Promise<DemoUser> {
    if (isApiMode()) {
      return veyroHttpRequest<DemoUser>(
        `/admin/owner/users/${encodeURIComponent(targetUserId)}/role`,
        {
          method: "PATCH",
          body: JSON.stringify({ nextRole }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertCanUpdatePrivilegedRole(actor, targetUserId, nextRole, store.users);

      const idx = store.users.findIndex((u) => u.id === targetUserId);
      if (idx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "User account not found.",
          ar: "الحساب غير موجود.",
        });
      }

      const target = store.users[idx]!;
      const updated: DemoUser = {
        ...target,
        role: nextRole,
      };
      store.users[idx] = updated;

      appendAudit(
        store,
        actor,
        "owner.role_updated",
        "user_role",
        updated.id,
        {
          en: `Changed role for ${updated.displayName.en} from ${target.role} to ${nextRole}`,
          ar: `تغيير دور ${updated.displayName.ar} من ${target.role} إلى ${nextRole}`,
        },
        {
          outcome: nextRole,
          previousValue: target.role,
          nextValue: nextRole,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async updatePlatformSettings(
    patch: Pick<
      PlatformSettings,
      | "maintenanceMode"
      | "requireCommercialRegForPublish"
      | "allowAiDiagnosticHandoff"
      | "maxVehiclesPerDriver"
    > &
      Partial<
        Pick<
          PlatformSettings,
          "directoryPageSize" | "directoryShowContactButtons"
        >
      >,
  ): Promise<PlatformSettings> {
    if (isApiMode()) {
      return veyroHttpRequest<PlatformSettings>("/admin/owner/settings", {
        method: "PATCH",
        body: JSON.stringify(patch),
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "owner:manage_settings");

      if (
        !Number.isInteger(patch.maxVehiclesPerDriver) ||
        patch.maxVehiclesPerDriver < 1 ||
        patch.maxVehiclesPerDriver > 20
      ) {
        throw new DataLayerError("VALIDATION", {
          en: "Max vehicles per driver must be a whole number between 1 and 20.",
          ar: "يجب أن يكون الحد الأقصى للمركبات رقماً صحيحاً بين ١ و ٢٠.",
        });
      }
      if (
        patch.directoryPageSize !== undefined &&
        (!Number.isInteger(patch.directoryPageSize) ||
          patch.directoryPageSize < 4 ||
          patch.directoryPageSize > 24)
      ) {
        throw new DataLayerError("VALIDATION", {
          en: "Directory page size must be a whole number between 4 and 24.",
          ar: "يجب أن يكون عدد العناصر بالصفحة رقماً صحيحاً بين ٤ و ٢٤.",
        });
      }

      const updated: PlatformSettings = {
        ...store.platformSettings,
        ...patch,
        updatedByUserId: actor.id,
        updatedAt: new Date().toISOString(),
      };
      store.platformSettings = updated;

      appendAudit(
        store,
        actor,
        "owner.settings_updated",
        "platform_settings",
        updated.id,
        {
          en: `Updated owner platform settings (maintenanceMode=${updated.maintenanceMode})`,
          ar: `تحديث إعدادات المنصة الحساسة (وضع الصيانة=${updated.maintenanceMode ? "نعم" : "لا"})`,
        },
        {
          outcome: "saved",
          nextValue: `maintenanceMode=${updated.maintenanceMode}`,
        },
      );
      writeDemoStore(store);
      return updated;
    });
  },

  async listServiceModerationQueue(): Promise<ServiceModerationQueueItem[]> {
    if (isApiMode()) {
      return veyroHttpRequest<ServiceModerationQueueItem[]>(
        "/admin/services/moderations",
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      assertActorPermission(actor, "admin:moderate_applications");

      return [...store.serviceModerations]
        .sort((a, b) => {
          if (a.status === "pending_review" && b.status !== "pending_review") {
            return -1;
          }
          if (b.status === "pending_review" && a.status !== "pending_review") {
            return 1;
          }
          return b.submittedAt.localeCompare(a.submittedAt);
        })
        .map((moderation) => {
          const service =
            store.services.find((s) => s.id === moderation.serviceId) ?? null;
          const revision =
            store.serviceRevisions.find((r) => r.id === moderation.revisionId) ??
            null;
          const providerProfile =
            store.providerProfiles.find(
              (p) => p.id === moderation.providerProfileId,
            ) ?? null;
          const owner = store.users.find((u) => u.id === moderation.ownerUserId);
          const categoryId =
            revision?.categoryIdSnapshot ?? service?.categoryId ?? "";
          const category =
            store.categories.find((c) => c.id === categoryId) ?? null;
          return {
            moderation,
            service,
            revision,
            providerProfile,
            owner,
            category,
          };
        });
    });
  },

  async reviewServiceModeration(
    moderationId: string,
    decision: ServiceModerationDecision,
    reviewerNote: string | LocalizedText,
    options?: {
      expectedUpdatedAt?: string;
      expectedRevisionId?: string;
    },
  ): Promise<{
    moderation: ServiceModerationRecord;
    service: ProviderService;
    revision: ServiceRevision;
  }> {
    if (isApiMode()) {
      return veyroHttpRequest<{
        moderation: ServiceModerationRecord;
        service: ProviderService;
        revision: ServiceRevision;
      }>(
        `/admin/services/moderations/${encodeURIComponent(moderationId)}/review`,
        {
          method: "POST",
          body: JSON.stringify({
            decision,
            reviewerNote,
            ...(options?.expectedUpdatedAt
              ? { expectedUpdatedAt: options.expectedUpdatedAt }
              : {}),
            ...(options?.expectedRevisionId
              ? { expectedRevisionId: options.expectedRevisionId }
              : {}),
          }),
        },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);

      const modIdx = store.serviceModerations.findIndex(
        (m) => m.id === moderationId,
      );
      if (modIdx === -1) {
        assertActorPermission(actor, "admin:moderate_applications");
        throw new DataLayerError("NOT_FOUND", {
          en: "Service moderation record was not found.",
          ar: "سجل مراجعة الخدمة غير موجود.",
        });
      }

      const currentMod = store.serviceModerations[modIdx]!;
      assertCanModerateServiceDecision(actor, currentMod.status, decision);

      if (
        options?.expectedUpdatedAt &&
        (currentMod.reviewedAt ?? currentMod.submittedAt) !==
          options.expectedUpdatedAt
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "This moderation record was already updated by another review. Please refresh.",
          ar: "تم تحديث سجل المراجعة هذا بواسطة قرار آخر. يرجى التحديث.",
        });
      }

      const serviceIdx = store.services.findIndex(
        (s) => s.id === currentMod.serviceId,
      );
      const revIdx = store.serviceRevisions.findIndex(
        (r) => r.id === currentMod.revisionId,
      );
      if (serviceIdx === -1 || revIdx === -1) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Associated service or revision record was not found.",
          ar: "الخدمة أو الإصدار المرتبط غير موجود.",
        });
      }

      const currentService = store.services[serviceIdx]!;
      const currentRevision = store.serviceRevisions[revIdx]!;

      if (
        options?.expectedRevisionId &&
        currentService.currentRevisionId !== options.expectedRevisionId
      ) {
        throw new DataLayerError("CONFLICT", {
          en: "A newer revision has been submitted for this service. Reload the latest version.",
          ar: "تم إرسال إصدار أحدث لهذه الخدمة. يرجى تحميل أحدث نسخة.",
        });
      }

      const normalizedNote = normalizeReviewerNoteInput(reviewerNote);
      if (
        (decision === "changes_requested" || decision === "suspended") &&
        !normalizedNote
      ) {
        throw new DataLayerError("VALIDATION", {
          en: "Reviewer feedback is required when requesting changes or suspending a service.",
          ar: "ملاحظة المراجع مطلوبة عند طلب تعديلات أو إيقاف الخدمة.",
        });
      }

      const now = new Date().toISOString();

      const updatedMod: ServiceModerationRecord = {
        ...currentMod,
        status: decision,
        reviewedAt: now,
        reviewedByUserId: actor.id,
        reviewerNote: normalizedNote ?? currentMod.reviewerNote,
      };
      store.serviceModerations[modIdx] = updatedMod;

      const updatedRevision: ServiceRevision = {
        ...currentRevision,
        moderationStatus: decision,
        reviewedAt: now,
        reviewedByUserId: actor.id,
        reviewerNote: normalizedNote ?? currentRevision.reviewerNote,
      };
      store.serviceRevisions[revIdx] = updatedRevision;

      let updatedService: ProviderService;
      if (decision === "approved") {
        updatedService = {
          ...currentService,
          categoryId:
            updatedRevision.categoryIdSnapshot ?? currentService.categoryId,
          title: updatedRevision.titleSnapshot,
          description:
            updatedRevision.descriptionSnapshot ?? currentService.description,
          priceEgp: updatedRevision.priceEgpSnapshot,
          estimatedMinutes:
            updatedRevision.estimatedMinutesSnapshot ??
            currentService.estimatedMinutes,
          governorate:
            updatedRevision.governorateSnapshot ?? currentService.governorate,
          addressSummary:
            updatedRevision.addressSnapshot ?? currentService.addressSummary,
          contactPhone:
            updatedRevision.contactPhoneSnapshot ?? currentService.contactPhone,
          whatsappNumber:
            updatedRevision.whatsappNumberSnapshot ??
            currentService.whatsappNumber,
          imageUrl: updatedRevision.imageUrlSnapshot ?? currentService.imageUrl,
          pricingNote:
            updatedRevision.pricingNoteSnapshot ?? currentService.pricingNote,
          status: "published",
          approvedRevisionId: updatedRevision.id,
          currentRevisionId: updatedRevision.id,
          moderationNote: normalizedNote,
          lastReviewedAt: now,
          updatedAt: now,
        };
      } else if (decision === "changes_requested") {
        const keepPublishedLive =
          currentService.status === "published" &&
          Boolean(currentService.approvedRevisionId);
        updatedService = {
          ...currentService,
          status: keepPublishedLive ? "published" : "changes_requested",
          moderationNote: normalizedNote,
          lastReviewedAt: now,
          updatedAt: now,
        };
      } else {
        updatedService = {
          ...currentService,
          status: "suspended",
          moderationNote: normalizedNote,
          lastReviewedAt: now,
          updatedAt: now,
        };
      }

      store.services[serviceIdx] = updatedService;

      appendAudit(
        store,
        actor,
        `admin.service_${decision}`,
        "service_moderation",
        updatedMod.id,
        {
          en: `Reviewed "${updatedRevision.titleSnapshot.en}" v${updatedRevision.version}: ${decision}`,
          ar: `مراجعة "${updatedRevision.titleSnapshot.ar}" الإصدار ${updatedRevision.version}: ${decision}`,
        },
        {
          outcome: decision,
          reason: normalizedNote?.en,
          previousValue: currentMod.status,
          nextValue: decision,
        },
      );

      writeDemoStore(store);
      return {
        moderation: updatedMod,
        service: updatedService,
        revision: updatedRevision,
      };
    });
  },

  async getAssistantStatus(): Promise<AssistantStatusPayload> {
    if (isApiMode()) {
      return veyroHttpRequest<AssistantStatusPayload>("/driver/assistant/status", {
        method: "GET",
        cache: "no-store",
      });
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      return {
        configured: false,
        allowAiDiagnosticHandoff: store.platformSettings.allowAiDiagnosticHandoff,
        providerMode: "veyro_rag",
        timeoutMs: 12000,
        safetyNotice: {
          en: "AI diagnostic guidance is advisory only and does not replace physical inspection by a qualified technician.",
          ar: "التوجيه التشخيصي بالذكاء الاصطناعي استرشادي فقط ولا يغني عن الفحص الفعلي لدى فني مختص.",
        },
      };
    });
  },

  async askAssistant(
    input: AskAssistantInput,
  ): Promise<AssistantChatResponse> {
    if (isApiMode()) {
      return veyroHttpRequest<AssistantChatResponse>("/driver/assistant/messages", {
        method: "POST",
        body: JSON.stringify(input),
      });
    }
    throw new DataLayerError("VALIDATION", {
      en: "Real AI chatbot gateway is only active when NEXT_PUBLIC_VEYRO_DATA_SOURCE=api.",
      ar: "بوابة المساعد الذكي الفعلية تعمل في وضع الخادم الحقيقي فقط.",
    });
  },
};

export const publicServicesService = {
  toBookingOption(item: PublicServiceListing) {
    return {
      id: item.id,
      title: item.titleSnapshot,
      subtitle: item.providerProfile.workshopName,
      fromPriceEgp: item.priceEgpSnapshot,
      estimatedMinutes: item.estimatedMinutesSnapshot,
      imageUrl: "/images/vehicles/service-car.png",
      categoryId: item.categoryIdSnapshot,
    };
  },
  async listPublishedServices(
    filters?: PublicServiceFilters,
  ): Promise<PublicServicesDirectoryData> {
    if (isApiMode()) {
      const params = new URLSearchParams();
      if (filters?.query?.trim()) {
        params.set("query", filters.query.trim());
      }
      if (filters?.categoryId?.trim()) {
        params.set("categoryId", filters.categoryId.trim());
      }
      if (filters?.governorate?.trim()) {
        params.set("governorate", filters.governorate.trim());
      }
      const qs = params.toString();
      return veyroHttpRequest<PublicServicesDirectoryData>(
        `/public/services${qs ? `?${qs}` : ""}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const allListings = store.services
        .map((service) => buildPublicServiceListing(store, service))
        .filter((item): item is PublicServiceListing => item !== null);

      const governoratesMap = new Map<string, LocalizedText>();
      for (const item of allListings) {
        const key = item.governorateSnapshot.en;
        if (!governoratesMap.has(key)) {
          governoratesMap.set(key, item.governorateSnapshot);
        }
      }

      const normalizedQuery = filters?.query?.trim().toLowerCase() ?? "";
      const categoryId = filters?.categoryId?.trim() ?? "";
      const governorate = filters?.governorate?.trim().toLowerCase() ?? "";

      const filtered = allListings.filter((item) => {
        if (categoryId && categoryId !== "all") {
          if (item.categoryIdSnapshot !== categoryId) return false;
        }
        if (governorate && governorate !== "all") {
          const govEn = item.governorateSnapshot.en.toLowerCase();
          const govAr = item.governorateSnapshot.ar.toLowerCase();
          const region = item.providerProfile.mapRegion?.toLowerCase() ?? "";
          if (
            govEn !== governorate &&
            govAr !== governorate &&
            region !== governorate &&
            !govEn.includes(governorate) &&
            !govAr.includes(governorate)
          ) {
            return false;
          }
        }
        if (normalizedQuery) {
          const haystack = [
            item.titleSnapshot.en,
            item.titleSnapshot.ar,
            item.descriptionSnapshot.en,
            item.descriptionSnapshot.ar,
            item.providerProfile.workshopName.en,
            item.providerProfile.workshopName.ar,
            item.governorateSnapshot.en,
            item.governorateSnapshot.ar,
            item.category?.name.en ?? "",
            item.category?.name.ar ?? "",
          ]
            .join(" ")
            .toLowerCase();
          if (!haystack.includes(normalizedQuery)) return false;
        }
        return true;
      });

      return {
        services: filtered,
        categories: store.categories.filter((c) => c.active),
        governorates: Array.from(governoratesMap.values()),
        totalPublishedCount: allListings.length,
        directoryPageSize: store.platformSettings.directoryPageSize ?? 8,
        directoryShowContactButtons:
          store.platformSettings.directoryShowContactButtons ?? true,
        maintenanceMode: store.platformSettings.maintenanceMode,
      };
    });
  },

  async getPublishedServiceById(
    serviceId: string,
  ): Promise<PublicServiceListing> {
    if (isApiMode()) {
      return veyroHttpRequest<PublicServiceListing>(
        `/public/services/${encodeURIComponent(serviceId)}`,
        { method: "GET", cache: "no-store" },
      );
    }
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const service = store.services.find((s) => s.id === serviceId);
      const listing = service
        ? buildPublicServiceListing(store, service)
        : null;
      if (!listing) {
        throw new DataLayerError("NOT_FOUND", {
          en: "Published service was not found.",
          ar: "الخدمة المنشورة غير موجودة.",
        });
      }
      return listing;
    });
  },
};

export const demoStoreService = {
  async resetDataset(): Promise<void> {
    return withAsyncBoundary(() => {
      const store = readDemoStore();
      const actor = resolveActorFromSession(store);
      const fresh = resetDemoStore();
      if (actor) {
        const preservedActor = fresh.users.find((u) => u.id === actor.id);
        if (preservedActor) {
          appendAudit(
            fresh,
            preservedActor,
            "demo_store.reset",
            "demo_store",
            "veyro:demo-db:v2",
            {
              en: "Reset local demo dataset to clean seed state",
              ar: "إعادة تعيين البيانات التجريبية المحلية للحالة الأولية",
            },
          );
          writeDemoStore(fresh);
        } else {
          clearDemoSession();
        }
      }
    });
  },
};
