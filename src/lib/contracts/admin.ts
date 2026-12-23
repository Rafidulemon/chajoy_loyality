/**
 * Management app: what the /api/admin routes send. Same conventions as dto.ts (ISO dates, { bn, en } pairs).
 */
import type { ActivityDto, BranchDto, CardDto, CustomerRowDto, FeedItemDto, Iso, OfferDto, ProgramDto, StaffRoleDto, TextPair } from './dto';

// ---------------------------------------------------------------------------------------------
// Dashboard (MG-01, MG-02)
// ---------------------------------------------------------------------------------------------

/** How far back the dashboard looks: the last 7, 30 or 90 Dhaka days, today included. */
export type DashboardDays = 7 | 30 | 90;

export type DashboardDto = {
  /** The outlets the numbers cover, or null for all of them. A manager or branch owner sees their own outlets only. */
  branchIds: string[] | null;
  days: DashboardDays;
  /** Each figure for the period, and for the same length of time just before it (for the change). */
  totals: {
    /** All members, or for an outlet view the members who joined there. Not tied to the period. */
    customers: number;
    newCustomers: number;
    newCustomersPrevious: number;
    /** Stamps given at the counter (purchases, net of undos). */
    stamps: number;
    stampsPrevious: number;
    visits: number;
    visitsPrevious: number;
    rewardsRedeemed: number;
    rewardsPrevious: number;
    /** Members with a visit in the period. */
    activeMembers: number;
    /** Members with 2+ visits in the period, divided by active members (0 to 1). */
    returnRate: number;
  };
  /** One row per Dhaka day of the period, oldest first. `day` is "YYYY-MM-DD". */
  daily: { day: string; stamps: number; visits: number; rewards: number; newCustomers: number }[];
  /** Counter work (stamps given and rewards handed out) by hour of the day in Dhaka, 0 to 23. */
  hours: { hour: number; count: number }[];
  /** Visits by weekday, 0 = Sunday. */
  weekdays: { weekday: number; visits: number }[];
  /** Each outlet's figures for the period, busiest first. Empty when the view covers a single outlet. */
  outlets: { id: string; name: TextPair; chip: string; stamps: number; visits: number; rewards: number; newCustomers: number }[];
  /** The reward items customers chose most in the period. */
  popularRewards: { id: string; name: TextPair; count: number }[];
  /** The members with the most visits in the period. */
  topCustomers: { id: string; name: string | null; visits: number }[];
  recent: FeedItemDto[];
  /** Company-wide, whatever the outlet: SMS and offers are not per outlet. */
  sms: { balance: number; usedThisMonth: number };
  offers: { live: number; paused: number; claims: number };
};

// ---------------------------------------------------------------------------------------------
// Customers (MG-04 to MG-07)
// ---------------------------------------------------------------------------------------------

export type CustomerSegment = 'all' | 'active' | 'ready' | 'inactive';

export type AdminCustomerListDto = {
  items: CustomerRowDto[];
  /** Customers matching the segment and search. */
  total: number;
  page: number;
  pageSize: number;
  /** Size of each group, for the tabs (they do not depend on the search). */
  counts: Record<CustomerSegment, number>;
};

export type AdminCustomerDto = {
  row: CustomerRowDto;
  profile: {
    birthday: string | null;
    smsConsent: boolean;
    language: 'bn' | 'en';
    joinedAt: Iso;
    /** Who opened the account: the customer themself, staff at the counter, or management. */
    joinedVia: 'self' | 'counter' | 'management';
    joinedBranch: TextPair | null;
    /** The staff member who added them. Null when they signed up themself. */
    createdBy: { name: string; role: StaffRoleDto } | null;
    /** False for someone staff added who has not finished the first-time setup in the app. */
    setupComplete: boolean;
    /** Private note for management. Always null for a branch owner, who may not read it. */
    note: string | null;
  };
  card: CardDto;
  program: ProgramDto;
  stats: { visits: number; lifetimeStamps: number; rewardsEarned: number; averageGapDays: number | null; favouriteReward: TextPair | null };
  activity: ActivityDto[];
  nextBefore: Iso | null;
};

export type AdjustResultDto = { card: CardDto; completed: number; entryId: string };

// ---------------------------------------------------------------------------------------------
// Program (MG-08 to MG-10)
// ---------------------------------------------------------------------------------------------

export type AdminProgramDto = {
  program: ProgramDto;
  /** Whether the birthday / double-stamp offers are live. Null when no such offer exists (it was deleted). */
  birthdayOn: boolean | null;
  doubleStampOn: boolean | null;
};

/** What saving a smaller card would do (MG-09), shown before saving. */
export type ProgramImpactDto = { cards: number; vouchers: number };

export type ProgramSaveResultDto = { program: ProgramDto; completed: ProgramImpactDto; birthdayOn: boolean | null; doubleStampOn: boolean | null };

// ---------------------------------------------------------------------------------------------
// Staff and outlets (MG-17, MG-18)
// ---------------------------------------------------------------------------------------------

export type StaffRowDto = {
  id: string;
  name: string;
  phone: string;
  email: string | null;
  role: StaffRoleDto;
  active: boolean;
  branches: { id: string; name: TextPair }[];
  lastSeenAt: Iso | null;
  /** Still on the first password they were given: they have not signed in and set their own yet. */
  mustChangePassword: boolean;
  /** Stamps this person gave today (Dhaka time). Null for roles that do not work the counter. */
  stampsToday: number | null;
};

export type AdminBranchDto = BranchDto & { staffCount: number; customerCount: number };

// ---------------------------------------------------------------------------------------------
// Activity log (MG-23): counter work from the ledger, management changes from the audit log
// ---------------------------------------------------------------------------------------------

/** A stamp, undo, reward given or new customer at the counter (the same line the dashboard shows). */
export type CounterLogItemDto = FeedItemDto & { source: 'counter' };

/** A change made in management (or a customer erasing their account), from the audit log. */
export type ChangeLogItemDto = {
  source: 'change';
  id: string;
  at: Iso;
  /** Dotted name such as "offer.create" or "branch.hours". The app turns it into a sentence. */
  action: string;
  actor: { kind: 'staff' | 'customer' | 'system'; id: string | null; name: string | null; role: StaffRoleDto | null };
  branch: TextPair | null;
  /** What was changed: a customer, staff member, offer, outlet, campaign, or the program. */
  target: { kind: string; id: string | null; name: string | null; title: TextPair | null; memberNo: number | null };
  /** A short, safe summary of the change for the sentence (never secrets). */
  details: Record<string, string | number | boolean | null> | null;
};

export type ActivityLogItemDto = CounterLogItemDto | ChangeLogItemDto;
export type ActivityLogDto = { items: ActivityLogItemDto[]; nextBefore: Iso | null };

// ---------------------------------------------------------------------------------------------
// Offers (MG-12, MG-13)
// ---------------------------------------------------------------------------------------------

export type AdminOfferDto = OfferDto & { claims: number };

// ---------------------------------------------------------------------------------------------
// SMS (MG-15, MG-16)
// ---------------------------------------------------------------------------------------------

export type SmsAudienceDto = 'all' | 'lapsed' | 'reward-ready' | 'birthday-week';
export type SmsCampaignStatusDto = 'draft' | 'scheduled' | 'sending' | 'sent' | 'failed';

export type SmsCampaignDto = {
  id: string;
  name: string;
  audience: SmsAudienceDto;
  message: string;
  unicode: boolean;
  /** SMS parts one recipient needs. */
  parts: number;
  recipients: number;
  /** recipients x parts. */
  smsNeeded: number;
  status: SmsCampaignStatusDto;
  scheduledAt: Iso | null;
  sentAt: Iso | null;
  sent: number;
  failed: number;
  /** Recipients who came to an outlet within 7 days of the send. */
  cameBack: number;
  createdAt: Iso;
};

export type SmsOverviewDto = {
  balance: number;
  usedThisMonth: number;
  /** Customers who agreed to offer SMS, per audience (BR-22). */
  audiences: Record<SmsAudienceDto, number>;
  campaigns: SmsCampaignDto[];
};
