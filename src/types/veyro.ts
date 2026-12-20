import type { DemoExpense } from "../lib/data/expenses";

export type Locale = "en" | "ar";

export type VeyroRole = "driver" | "provider" | "admin" | "owner";

export type StatusTone =
  | "healthy"
  | "warning"
  | "critical"
  | "info"
  | "neutral";

export interface LocalizedText {
  en: string;
  ar: string;
}

export type Permission =
  | "driver:read_own"
  | "driver:write_own"
  | "provider:read_own"
  | "provider:write_own"
  | "admin:read_ops"
  | "admin:moderate_applications"
  | "admin:manage_categories"
  | "admin:view_audit"
  | "owner:manage_roles"
  | "owner:manage_settings";

export type RouteFamily =
  | "driver"
  | "provider"
  | "admin"
  | "owner_governance";

export interface DemoUser {
  id: string;
  email?: string;
  role: VeyroRole;
  displayName: LocalizedText;
  handle: string;
  avatarInitials: string;
  governorate: LocalizedText;
  providerProfileId?: string;
  summaryHint: LocalizedText;
  active: boolean;
  suspendedAt?: string;
  suspendedReason?: LocalizedText;
}

export interface DemoSession {
  userId: string;
  role: VeyroRole;
  issuedAt: string;
}

export type DiagnosticKnowledgeReviewStatus =
  | "draft"
  | "reviewed"
  | "needs_update";

export interface DiagnosticKnowledgeEntry {
  id: string;
  code: string;
  system: LocalizedText;
  description: LocalizedText;
  defaultSeverity: "warning" | "critical" | "info";
  sampleExplanation: LocalizedText;
  reviewStatus: DiagnosticKnowledgeReviewStatus;
  active: boolean;
  reviewerNote?: string;
  updatedAt: string;
  updatedByUserId?: string;
}

export interface DiagnosticCode {
  code: string;
  system: LocalizedText;
  description: LocalizedText;
  severity: "warning" | "critical" | "info";
  sampleExplanation?: LocalizedText;
}

export type ScanSourceType =
  | "simulator"
  | "manual"
  | "upload_json"
  | "upload_csv"
  | "usb_live"
  | "ble_live"
  | "ble_simulated";

export type SimulatorScenarioId = "normal" | "misfire" | "overheating";

export type ScanVerificationStatus =
  | "simulated"
  | "user_reported"
  | "device_unverified";

export interface DiagnosticReadingWithUnit {
  value: number;
  unit: "rpm" | "V" | "°C";
}

export interface VehicleScanSummary {
  id: string;
  vehicleId: string;
  ownerUserId: string;
  scannedAt: LocalizedText;
  createdAtIso: string;
  status: StatusTone;
  statusLabel: LocalizedText;
  dtcCount: number;
  sourceType: ScanSourceType;
  verificationStatus?: ScanVerificationStatus;
  isSimulated: boolean;
  adapterName: string;
  clientRequestId?: string;
  scenarioId?: SimulatorScenarioId;
  rpm?: number;
  batteryVoltage: string;
  coolantTempC: number;
  readings?: {
    rpm?: DiagnosticReadingWithUnit;
    batteryVoltage?: DiagnosticReadingWithUnit;
    coolantTempC?: DiagnosticReadingWithUnit;
  };
  codes: DiagnosticCode[];
  recommendation: LocalizedText;
}

export interface VehicleRecord {
  id: string;
  ownerUserId: string;
  nickname?: string;
  make: string;
  model: string;
  makeModel: string;
  year: number;
  trim?: string;
  plateNumber?: string;
  vinMasked?: string;
  mileageKm: number;
  fuelType: LocalizedText;
  obdPaired: boolean;
  updatedAt?: string;
}

export interface VehicleWithLatestScan extends VehicleRecord {
  latestScan: VehicleScanSummary | null;
  scanCount: number;
}

export type DistanceUnit = "km" | "mi";
export type ObdProtocolPreference = "auto_ble" | "elm327_wifi" | "manual";

export interface DriverPreferences {
  userId: string;
  preferredLocale: Locale;
  distanceUnit: DistanceUnit;
  scanRemindersEnabled: boolean;
  maintenanceAlertsEnabled: boolean;
  preferredObdProtocol: ObdProtocolPreference;
  updatedAt: string;
}

export type OnboardingStatus =
  | "draft"
  | "submitted"
  | "under_review"
  | "approved"
  | "rejected";

export type WorkshopMapRegion =
  | "cairo_east"
  | "cairo_south"
  | "giza"
  | "alexandria";

export interface ProviderCoordinates {
  lat: number;
  lng: number;
}

export interface ProviderProfile {
  id: string;
  ownerUserId: string;
  workshopName: LocalizedText;
  governorate: LocalizedText;
  addressSummary: LocalizedText;
  baysCount: number;
  contactExt: string;
  contactPhone?: string;
  whatsappNumber?: string;
  mapRegion?: WorkshopMapRegion;
  coordinates?: ProviderCoordinates;
  coordinatesApproximate?: boolean;
  primaryCategoryId?: string;
  bio?: LocalizedText;
  onboardingStatus: OnboardingStatus;
  suspended?: boolean;
  suspendedAt?: string;
  suspendedByUserId?: string;
  suspendedReason?: LocalizedText;
  updatedAt: string;
}

export interface ProviderApplication {
  id: string;
  providerProfileId: string;
  ownerUserId: string;
  commercialRegRef: string;
  diagnosticCapabilities: LocalizedText;
  primaryCategoryId?: string;
  applicantName?: string;
  status: OnboardingStatus;
  reviewerNote?: LocalizedText;
  submittedAt: string;
  updatedAt: string;
}

export interface ServiceCategory {
  id: string;
  slug: string;
  name: LocalizedText;
  description: LocalizedText;
  active: boolean;
}

export type ServiceLifecycleStatus =
  | "draft"
  | "pending_review"
  | "changes_requested"
  | "published"
  | "suspended"
  | "unpublished";

export type ServiceModerationStatus =
  | "draft"
  | "pending_review"
  | "changes_requested"
  | "approved"
  | "suspended"
  | "unpublished";

export interface ServiceModerationRecord {
  id: string;
  serviceId: string;
  revisionId: string;
  providerProfileId: string;
  ownerUserId: string;
  status: Exclude<ServiceModerationStatus, "draft">;
  snapshotVersion: number;
  submittedAt: string;
  submittedByUserId: string;
  reviewedAt?: string;
  reviewedByUserId?: string;
  reviewerNote?: LocalizedText;
  clientRequestId?: string;
}

export interface ProviderService {
  id: string;
  providerProfileId: string;
  ownerUserId: string;
  categoryId: string;
  title: LocalizedText;
  description: LocalizedText;
  priceEgp: number;
  estimatedMinutes: number;
  status: ServiceLifecycleStatus;
  currentRevisionId: string;
  approvedRevisionId?: string;
  governorate?: LocalizedText;
  addressSummary?: LocalizedText;
  contactPhone?: string;
  whatsappNumber?: string;
  imageUrl?: string;
  pricingNote?: LocalizedText;
  moderationNote?: LocalizedText;
  lastSubmittedAt?: string;
  lastReviewedAt?: string;
  updatedAt: string;
}

export interface ServiceRevision {
  id: string;
  serviceId: string;
  providerProfileId: string;
  version: number;
  titleSnapshot: LocalizedText;
  priceEgpSnapshot: number;
  descriptionSnapshot?: LocalizedText;
  categoryIdSnapshot?: string;
  estimatedMinutesSnapshot?: number;
  governorateSnapshot?: LocalizedText;
  addressSnapshot?: LocalizedText;
  contactPhoneSnapshot?: string;
  whatsappNumberSnapshot?: string;
  imageUrlSnapshot?: string;
  pricingNoteSnapshot?: LocalizedText;
  moderationStatus?: ServiceModerationStatus;
  reviewerNote?: LocalizedText;
  submittedAt?: string;
  reviewedAt?: string;
  reviewedByUserId?: string;
  clientRequestId?: string;
  changeNote: LocalizedText;
  createdAt: string;
  createdByUserId: string;
}

export interface ProviderBookingRow {
  id: string;
  providerProfileId: string;
  ownerUserId: string;
  reference: string;
  customerName: LocalizedText;
  vehicleLabel: string;
  plateNumber: string;
  serviceType: LocalizedText;
  scanSummary: string;
  scheduledSlot: LocalizedText;
  status: StatusTone;
  statusLabel: LocalizedText;
}

export interface MaintenanceRecord {
  id: string;
  vehicleId: string;
  ownerUserId: string;
  title: string;
  serviceDateIso: string;
  mileageKm: number;
  costEgp?: number;
  workshopName?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface MaintenanceReminder {
  id: string;
  vehicleId: string;
  ownerUserId: string;
  title: string;
  triggerType: "mileage" | "date";
  targetMileageKm?: number;
  dueDateIso?: string;
  status: "active" | "completed";
  completedAt?: string;
  notes?: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlatformSettings {
  id: string;
  maintenanceMode: boolean;
  requireCommercialRegForPublish: boolean;
  allowAiDiagnosticHandoff: boolean;
  maxVehiclesPerDriver: number;
  directoryPageSize?: number;
  directoryShowContactButtons?: boolean;
  updatedByUserId: string;
  updatedAt: string;
}

export interface AuditEventMetadata {
  outcome?: string;
  reason?: string;
  previousValue?: string;
  nextValue?: string;
}

export interface AuditEvent {
  id: string;
  actorUserId: string;
  actorRole: VeyroRole;
  action: string;
  targetType:
    | "auth"
    | "vehicle"
    | "scan"
    | "driver_preferences"
    | "provider_profile"
    | "provider_application"
    | "service"
    | "service_moderation"
    | "category"
    | "user_role"
    | "user_status"
    | "dtc_knowledge"
    | "platform_settings"
    | "demo_store"
    | "maintenance_record"
    | "maintenance_reminder";
  targetId: string;
  summary: LocalizedText;
  metadata?: AuditEventMetadata;
  createdAt: string;
}

export type ConsumerBookingStatus =
  | "pending"
  | "rejected"
  | "confirmed"
  | "on_the_way"
  | "in_progress"
  | "completed"
  | "cancelled";

export interface MechanicProfileRecord {
  id: string;
  name: LocalizedText;
  title: LocalizedText;
  rating?: number;
  reviewsLabel: LocalizedText;
  distanceKm: number;
  certified: boolean;
  available: boolean;
  about: LocalizedText;
  specialties: LocalizedText;
  governorate: LocalizedText;
  coordinates: ProviderCoordinates;
  startingPriceEgp: number;
  providerProfileId?: string;
  ownerUserId?: string;
  source?: "veyro" | "google_places";
  placeId?: string;
  address?: LocalizedText;
  phone?: string;
  website?: string;
  openNow?: boolean | null;
  googleMapsUrl?: string;
  estimatedMinutes?: number;
  reviewsCount?: number;
}

export interface ConsumerServicePackage {
  id: string;
  title: LocalizedText;
  subtitle: LocalizedText;
  fromPriceEgp: number;
  estimatedMinutes: number;
  imageUrl: string;
  categoryId: string;
}

export interface ConsumerBookingRecord {
  driverName?: LocalizedText;
  id: string;
  bookingNumber: string;
  driverUserId: string;
  vehicleId: string;
  vehicleLabel: string;
  plateNumber: string;
  serviceId: string;
  serviceTitle: LocalizedText;
  mechanicId: string;
  mechanicName: LocalizedText;
  providerOwnerUserId?: string;
  scheduledDateIso: string;
  scheduledTimeSlot: string;
  locationType: "my_location" | "workshop";
  addressText: string;
  locationNotes?: string;
  paymentMethod: "cash" | "card";
  cardLast4?: string;
  basePriceEgp: number;
  serviceFeeEgp: number;
  totalEgp: number;
  status: ConsumerBookingStatus;
  etaMinutes?: number;
  cancelReason?: string;
  ratingStars?: number;
  ratingTags?: string[];
  ratingComment?: string;
  createdAt: string;
  updatedAt: string;
}

export interface SavedAddressRecord {
  id: string;
  ownerUserId: string;
  label: string;
  addressLine: string;
  city: string;
  notes?: string;
  isDefault: boolean;
  createdAt: string;
}

export interface SavedPaymentCardRecord {
  id: string;
  ownerUserId: string;
  brand: "Visa" | "Mastercard" | "Meeza";
  holderName: string;
  last4: string;
  expiry: string;
  isDefault: boolean;
}

export interface UserNotificationRecord {
  id: string;
  userId: string;
  title: LocalizedText;
  body: LocalizedText;
  category: "booking" | "diagnostic" | "promo" | "system";
  unread: boolean;
  href?: string;
  createdAt: string;
}

export interface ChatMessageItem {
  id: string;
  senderType: "user" | "peer" | "ai";
  senderName: LocalizedText;
  text: string;
  createdAt: string;
}

export interface ChatThreadRecord {
  id: string;
  ownerUserId: string;
  peerId: string;
  peerName: LocalizedText;
  peerRoleLabel: LocalizedText;
  peerType: "mechanic" | "support" | "ai";
  unreadCount: number;
  updatedAt: string;
  messages: ChatMessageItem[];
}

export interface AssistantStatusPayload {
  configured: boolean;
  allowAiDiagnosticHandoff: boolean;
  providerMode: "veyro_rag" | "openai_compatible";
  timeoutMs: number;
  safetyNotice: LocalizedText;
}

export interface AssistantHistoryMessage {
  role: "user" | "assistant";
  text: string;
}

export interface AskAssistantInput {
  message: string;
  locale: Locale;
  scanId?: string;
  history?: AssistantHistoryMessage[];
}

export interface AssistantChatResponse {
  reply: string;
  safetyNotice?: string;
  severity: "info" | "warning" | "critical";
  probableCauses: string[];
  recommendedActions: string[];
  citations: Array<{ code?: string; title: string }>;
  disclaimer: string;
  model?: string;
  attachedScanSummary?: {
    scanId: string;
    makeModel?: string;
    codes: string[];
    sourceType: ScanSourceType;
    verificationStatus: ScanVerificationStatus;
  };
}

export interface DemoStoreSchema {
  schemaVersion: number;
  updatedAt: string;
  users: DemoUser[];
  vehicles: VehicleRecord[];
  scans: VehicleScanSummary[];
  activeVehicleByUser: Record<string, string | null>;
  driverPreferences: Record<string, DriverPreferences>;
  providerProfiles: ProviderProfile[];
  providerApplications: ProviderApplication[];
  categories: ServiceCategory[];
  services: ProviderService[];
  serviceRevisions: ServiceRevision[];
  serviceModerations: ServiceModerationRecord[];
  dtcKnowledge: DiagnosticKnowledgeEntry[];
  bookings: ProviderBookingRow[];
  mechanics?: MechanicProfileRecord[];
  servicePackages?: ConsumerServicePackage[];
  expenses?: DemoExpense[];
  expenseCategories?: { id: string; name: string; ownerUserId: string; normalizedName: string }[];
  consumerBookings?: ConsumerBookingRecord[];
  savedAddresses?: SavedAddressRecord[];
  savedCards?: SavedPaymentCardRecord[];
  notifications?: UserNotificationRecord[];
  chatThreads?: ChatThreadRecord[];
  maintenanceRecords: MaintenanceRecord[];
  maintenanceReminders: MaintenanceReminder[];
  platformSettings: PlatformSettings;
  auditEvents: AuditEvent[];
}
