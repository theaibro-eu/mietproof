export type Role = "tenant" | "landlord";
export type Author = "landlord" | "tenant";
export type ApartmentMode = "shared" | "independent";
export type Phase = "move_in" | "move_out";
export type Classification = "PRE_EXISTING" | "NORMAL_WEAR" | "NEW_DAMAGE" | "NO_MOVE_IN_BASELINE";
export type FindingCategory = "CRACK" | "HOLE" | "SCRATCH" | "STAIN" | "BURN" | "WATER_DAMAGE" | "BROKEN_FIXTURE" | "MISSING_FIXTURE" | "PAINT_DAMAGE" | "OTHER";
export type FindingSurface = "wall" | "ceiling" | "floor" | "door" | "window" | "cabinet" | "furniture_inventory" | "sanitary" | "appliance" | "other";
export type LifespanStatus = "verified_at" | "fallback_ch" | "user_set";
export type ChecklistItemKind = "photo" | "check" | "photo+check";

export type PropertyType =
  | "individual_room"
  | "studio"
  | "one_bedroom"
  | "two_bedroom"
  | "three_bedroom"
  | "four_plus_bedroom"
  | "shared_apartment"
  | "house"
  | "custom";

export type RoomType =
  | "bedroom"
  | "living_room"
  | "kitchen"
  | "kitchen_area"
  | "bathroom"
  | "toilet"
  | "hallway"
  | "balcony"
  | "terrace"
  | "storage"
  | "cellar"
  | "office"
  | "laundry"
  | "common_space"
  | "garage"
  | "garden"
  | "other";

export type ExtraSpace = "hallway" | "storage" | "cellar" | "office" | "laundry" | "garage" | "garden";

/** `null` means "I don't know" or not asked for this property type. */
export interface PropertyDetails {
  sizeSqm: number | null;
  bedrooms: number | null;
  bathrooms: number | null;
  livingRooms: number | null;
  kitchen: "separate" | "open" | "none" | null;
  separateToilet: boolean | null;
  outdoor: "balcony" | "terrace" | "both" | "none" | null;
  extras: ExtraSpace[];
  roomsCustomized: boolean;
  /** Year each lifespan item was installed or last renewed, keyed by lifespan key (e.g. wall_paint: 2023). */
  itemYears?: Record<string, number>;
  depositEur?: number | null;
}

export interface PropertyRoom {
  slug: string;
  name: string;
  type: RoomType;
  selectedItems?: ChecklistItem[];
}

export interface Furniture {
  furnished: boolean | null;
  items: string[];
}

export type MergeStatus = "agreed" | "different" | "landlord_only" | "tenant_only";
export type Severity = "minor" | "moderate" | "severe";
export type Trade = "painter" | "plumber" | "carpenter" | "electrician" | "flooring" | "cleaning" | "other";
export type RateUnit = "m2" | "m" | "piece" | "hour";

export interface CostSourceLink {
  uri: string;
  title: string;
}

/** Repair cost inputs stored on a finding (findings.cost_estimate). Totals are always computed in lib/costing.ts. */
export interface RepairCostEstimate {
  origin: "web" | "benchmark";
  trade: Trade;
  laborHours: number;
  hourlyEur: [number, number];
  calloutEur: number;
  materialsEur: number;
  materialsList: string[];
  sources: CostSourceLink[];
  verified: boolean;
  note: string;
  createdAt: string;
}

/** AI-described repair. Never contains prices; costs are computed in lib/costing.ts. */
export interface RepairPlan {
  whatIsRequired: string[];
  materialsNeeded: string[];
  trade: Trade;
  estimatedLaborHours: number;
  quantity: number;
  unit: RateUnit;
}

/** One AI-localised damage. box2d is Gemini's [ymin, xmin, ymax, xmax] on a 0–1000 scale. */
export interface Damage {
  room: string;
  sourcePhotoId: string;
  sourcePhotoUrl: string;
  videoTimestamp: number | null;
  damageLabel: string;
  locationDescription: string;
  severity: Severity;
  box2d: [number, number, number, number];
  expertSuggestion: string;
  itemCategory: string;
  confidence: number;
  visibleIn: "landlord" | "tenant" | "both";
}

export interface MergedItem {
  room: string;
  itemKey: string;
  status: MergeStatus;
  discrepancyDetected: boolean;
  damages: Damage[];
  userActionSuggestion: string;
  landlordView: string;
  tenantView: string;
  note: string;
}

export interface MergeCounts { agreed: number; different: number; landlordOnly: number; tenantOnly: number }

export interface MergedReport {
  generatedAt: string;
  summary: string;
  aiUsed: boolean;
  needsManualReview?: boolean;
  sourceSignature?: string;
  counts?: MergeCounts;
  debugError?: string;
  items: MergedItem[];
}

export interface Apartment {
  id: string;
  label: string;
  address: string | null;
  createdAt: string;
  moveInLockedAt: string | null;
  moveInHash: string | null;
  moveOutLockedAt: string | null;
  moveOutHash: string | null;
  finalPdfHash: string | null;
  propertyType: PropertyType | null;
  propertyDetails: PropertyDetails;
  rooms: PropertyRoom[];
  inviteCode: string | null;
  tenantLabel: string | null;
  tenantEmail: string | null;
  tenantPhone: string | null;
  landlordName: string | null;
  tenantMoveOutSubmittedAt: string | null;
  tenantMoveOutHash: string | null;
  unitNumber: string | null;
  roomNumber: string | null;
  furniture: Furniture;
  mode: ApartmentMode;
  ownerUsername: string | null;
  tenantConfirmedAt: string | null;
  mergedReport: MergedReport | null;
}

export interface Entry {
  id: string;
  apartmentId: string;
  phase: Phase;
  room: string;
  itemKey: string;
  photoUrl: string | null;
  photoUrls: string[];
  videoUrl: string | null;
  videoThumbUrl: string | null;
  checkOk: boolean | null;
  note: string | null;
  aiClassification: Classification | null;
  aiDescription: string | null;
  aiReasoning: string | null;
  classification: Classification | null;
  confirmed: boolean;
  lifespanKey: string | null;
  repairQuoteEur: number | null;
  itemAgeYears: number | null;
  submittedBy: Author;
  aiCostMin: number | null;
  aiCostMax: number | null;
  fileSha256: string | null;
  photoMeta: Record<string, PhotoMeta>;
  updatedAt: string;
}

export interface PhotoMeta {
  sha256: string;
  uploadedAt: string;
}

export interface MetersKeys {
  apartmentId: string;
  phase: Phase;
  keysCount: number | null;
  keysConfirmed: boolean;
}

export interface ChecklistItem {
  key: string;
  label: string;
  kind: ChecklistItemKind;
  lifespanKey?: string;
}

export interface ChecklistRoom {
  slug: string;
  title: string;
  type: RoomType;
  tips: string[];
  items: ChecklistItem[];
}

export interface LifespanEntry {
  key: string;
  label: string;
  years: number | null;
  status: LifespanStatus;
  sourceName: string;
  sourceUrl: string;
  sourceDate: string | null;
  note: string;
}

export interface ZeitwertLine {
  entryId: string;
  label: string;
  quoteEur: number;
  ageYears: number;
  lifespanYears: number;
  ratioRemaining: number;
  maxFairEur: number;
  savedEur: number;
  sourceName: string;
  sourceUrl: string;
  status: LifespanStatus;
}

export interface CompletenessIssue {
  room: string;
  itemKey?: string;
  message: string;
  fixHref: string;
}

export interface AuditFinding {
  room: string;
  itemKey: string;
  message: string;
}

export interface ReportDamage {
  finding: DamageFinding;
  label: string;
  submittedBy: Author;
  beforeUrl: string | null;
  afterUrl: string | null;
  afterSha256: string | null;
  line: ZeitwertLine | null;
  costSourceDetail: string | null;
  deductionRange: [number, number];
  deductionReason: string;
  deductionSteps: string[];
  response: ClaimResponse | null;
}

export interface HandoverMessage {
  id: string;
  senderRole: "landlord" | "tenant";
  topic: "maintenance" | "heating_water" | "appliance" | "general" | null;
  message: string;
  createdAt: string;
}

export interface ReportSource {
  kind: "Web price" | "Unverified benchmark" | "Lifespan";
  label: string;
  sourceName: string;
  sourceUrl: string;
  sourceDate: string | null;
}

export interface ReportTimelineEvent {
  label: string;
  at: string | null;
  hash: string | null;
  detail?: string;
}

export interface ReportPayload {
  apartment: Apartment;
  moveInEntries: Entry[];
  moveOutEntries: Entry[];
  lines: ZeitwertLine[];
  totals: { demandEur: number; maxFairEur: number; savedEur: number };
  damages: ReportDamage[];
  deductionTotal: [number, number];
  depositEur: number | null;
  remainingDeposit: [number, number] | null;
  sources: ReportSource[];
  claims: ClaimSnapshot[];
  responses: ClaimResponse[];
  timeline: ReportTimelineEvent[];
  generatedAt: string;
}

export interface ClaimLine extends ZeitwertLine {
  room: string;
  itemKey: string;
  findingId?: string;
  damageLabel?: string | null;
  locationDescription?: string | null;
  severity?: Severity | null;
  expertSuggestion?: string | null;
  box?: [number, number, number, number];
  sourcePhotoUrl?: string | null;
  sourceSha256?: string | null;
  cropUrl?: string | null;
  cropSha256?: string | null;
  costSource?: "quote" | "estimate";
  costSourceDetail?: string;
  deductionMin?: number;
  deductionSteps?: string[];
  repairSteps?: string[];
}

export interface ClaimSnapshot {
  id: string;
  tenancyId: string;
  version: number;
  lines: ClaimLine[];
  totals: { demandEur: number; maxFairEur: number; savedEur: number };
  sentAt: string;
  hash: string;
}

export interface ClaimResponse {
  id: string;
  claimId: string;
  lineKey: string;
  response: "accepted" | "disputed";
  comment: string | null;
  counterAmountEur: number | null;
  respondedAt: string;
}

export interface DamageFinding {
  id: string;
  entryId: string;
  category: FindingCategory;
  surface: FindingSurface;
  box: [number, number, number, number];
  aiClassification: Classification;
  classification: Classification;
  confirmed: boolean;
  neutralDescription: string;
  reasoning: string;
  confidence: "low" | "medium" | "high";
  damageLabel: string | null;
  locationDescription: string | null;
  severity: Severity | null;
  expertSuggestion: string | null;
  itemCategory: string | null;
  confidenceScore: number | null;
  sourcePhotoUrl: string | null;
  sourceSha256: string | null;
  videoTimestamp: number | null;
  cropUrl: string | null;
  cropSha256: string | null;
  rejected: boolean;
  quoteEur: number | null;
  ageYears: number | null;
  lifespanKey: string | null;
  customLifespanYears: number | null;
  costSource: "quote" | "estimate" | null;
  costReferenceKey: string | null;
  estimatedSize: string | null;
  repairPlan: RepairPlan | null;
  costEstimate: RepairCostEstimate | null;
  createdAt: string;
}