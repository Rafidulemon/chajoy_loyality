/**
 * Who may do what: the staff permission matrix from section 6 of the business documentation (MG-22).
 * The server enforces it on every request; the apps use it only to hide what a person cannot use.
 */
export type StaffRole = 'CASHIER' | 'MANAGER' | 'BRANCH_OWNER' | 'ADMIN' | 'SUPER_ADMIN';

const ALL: readonly StaffRole[] = ['CASHIER', 'MANAGER', 'BRANCH_OWNER', 'ADMIN', 'SUPER_ADMIN'];
/** Head office: every outlet, every rule. A super admin also manages the admin accounts (see manageableRoles). */
const HEAD_OFFICE: readonly StaffRole[] = ['ADMIN', 'SUPER_ADMIN'];
const MANAGEMENT: readonly StaffRole[] = ['MANAGER', ...HEAD_OFFICE];
/** Everyone who may open the management panel. A branch owner sees only their own outlets in it. */
const PANEL: readonly StaffRole[] = ['MANAGER', 'BRANCH_OWNER', ...HEAD_OFFICE];

export const PERMISSIONS = {
  /** Scan a customer, add stamps, redeem vouchers, undo a stamp just added, add a new customer. */
  'counter.work': ALL,
  /** Find a customer by number and see today's list. */
  'customers.search': ALL,
  /** Go over the daily limit directly. Anyone else needs a manager's password instead (approveOverride). */
  'limit.override': MANAGEMENT,
  /** Adjust a customer's stamps by hand, with a reason. */
  'stamps.adjust': MANAGEMENT,
  /** The customer list. A branch owner sees the customers registered at their own outlets (customerScope). */
  'customers.list': PANEL,
  /** Add a customer from management, and read and write the private note. */
  'customers.edit': MANAGEMENT,
  'offers.manage': MANAGEMENT,
  'sms.send': MANAGEMENT,
  'dashboard.view': PANEL,
  /** Read the company-wide setup: the loyalty card, the outlets and the settings. */
  'company.view': MANAGEMENT,
  /** The activity log. A manager or branch owner sees their own outlets and their own changes; an admin sees everything. */
  'audit.view': PANEL,
  /** The Staff screen. Whose accounts a person may add and change is manageableRoles. */
  'staff.manage': ['BRANCH_OWNER', ...HEAD_OFFICE],
  'program.edit': HEAD_OFFICE,
  'outlets.manage': HEAD_OFFICE,
  /** Contact details, links and the rules on the Settings screen. Managers can read them (they shape what they see). */
  'settings.manage': HEAD_OFFICE,
  'customers.export': HEAD_OFFICE,
  /** Set the SMS balance to what the SMS gateway account holds. */
  'sms.balance': HEAD_OFFICE,
  /** Poster ads shown inside outlets in Penguin Run, the customer app's game. */
  'ads.manage': MANAGEMENT,
  /** The game's reward, coin target and rules. */
  'game.manage': HEAD_OFFICE,
} as const satisfies Record<string, readonly StaffRole[]>;

export type Permission = keyof typeof PERMISSIONS;

export const can = (role: StaffRole, permission: Permission): boolean => (PERMISSIONS[permission] as readonly StaffRole[]).includes(role);

/** Admins work across every outlet and are assigned to none. Everyone else works at the outlets on their account. */
export const seesAllOutlets = (role: StaffRole): boolean => HEAD_OFFICE.includes(role);

/** Whose accounts a role may add and change on the Staff screen. A branch owner: the cashiers of their own outlets only. */
export function manageableRoles(role: StaffRole): readonly StaffRole[] {
  switch (role) {
    case 'SUPER_ADMIN':
      return ['CASHIER', 'MANAGER', 'BRANCH_OWNER', 'ADMIN'];
    case 'ADMIN':
      return ['CASHIER', 'MANAGER', 'BRANCH_OWNER'];
    case 'BRANCH_OWNER':
      return ['CASHIER'];
    default:
      return [];
  }
}

/**
 * The outlets a view covers: null for all of them. An admin may narrow it to any outlet, everyone else to one of their own;
 * asking for somebody else's outlet gives them their own.
 */
export function outletScope(role: StaffRole, ownBranchIds: string[], requested?: string): string[] | null {
  if (seesAllOutlets(role)) return requested ? [requested] : null;
  return requested && ownBranchIds.includes(requested) ? [requested] : ownBranchIds;
}

/** The outlets whose registered customers a role may see in management, or null for every customer. */
export const customerScope = (role: StaffRole, ownBranchIds: string[]): string[] | null => (role === 'BRANCH_OWNER' ? ownBranchIds : null);

/** Everyone but a cashier confirms a one-time code after the password (MG-21). */
export const needsSignInCode = (role: StaffRole): boolean => role !== 'CASHIER';

/** Managers and admins see any customer's full number. Cashiers and branch owners see it masked at the counter (NF-08). */
export const seesFullPhone = (role: StaffRole): boolean => MANAGEMENT.includes(role);

/**
 * The outlets ticked in the staff form: what was picked so far, or where the form starts while nothing is (`picked` is null).
 * A cashier has exactly one, so the form starts at the main outlet. Everyone else who is tied to outlets starts with none
 * ticked, unless there is only one: an outlet nobody chose must never be handed out by accident.
 */
export function formOutlets(role: StaffRole, picked: string[] | null, outlets: { id: string; main?: boolean }[]): string[] {
  if (seesAllOutlets(role)) return [];
  if (role === 'CASHIER') {
    const start = (outlets.find((o) => o.main) ?? outlets[0])?.id;
    return picked?.length ? picked.slice(0, 1) : start ? [start] : [];
  }
  return picked ?? (outlets.length === 1 ? [outlets[0].id] : []);
}
