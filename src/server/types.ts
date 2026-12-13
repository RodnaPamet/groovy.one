export type Agency = { id: string; name: string };
export type Workspace = { agencyId: string; id: string; name: string; agency: string; role: "admin" | "editor" | "viewer" };
export type Session = { support?: boolean; agencies: Agency[]; id: string; email: string; workspaces: Workspace[] };
export type Stage = { id: string; name: string };
export type Opportunity = { id: string; title: string; value: number; stageId: string };

export type Contact = {
  id: string;
  name: string;
  email: string;
  phone: string;
  company: string;
  owner: string;
  notes: string;
  source: string;
  createdAt: string;
  version: number;
  opportunity: Opportunity;
};

export type CrmData = {
  workspaceId: string;
  workspaces: Workspace[];
  stages: Stage[];
  contacts: Contact[];
};

export type ContactInput = Pick<Contact, "name"> &
  Partial<Pick<Contact, "email" | "phone" | "company" | "owner" | "notes" | "source">> &
  Partial<Pick<Opportunity, "title" | "value" | "stageId">>;

export type ContactUpdate = Pick<Contact, "id" | "version"> & Partial<ContactInput>;

export type Assignment = { workspaceId: string; role: "editor" | "viewer" };
export type StaffMember = {
  id: string;
  revision: number;
  email: string;
  status: "active" | "pending" | "expired" | "revoked";
  assignments: Assignment[];
  direct: { workspaceId: string; role: Workspace["role"] }[];
};
export type StaffRoster = {
  clients: { id: string; name: string }[];
  staff: StaffMember[];
  code?: string;
};

export interface Transaction {
  query<T = Record<string, unknown>>(sql: string, values?: unknown[]): Promise<{ rows: T[]; affectedRows?: number }>;
  exec(sql: string): Promise<unknown>;
}
export interface Database extends Transaction {
  transaction<T>(use: (tx: Transaction) => Promise<T>): Promise<T>;
  close(): Promise<void>;
  readonly closed: boolean;
}

export type JobSummary = {
  id: string;
  kind: "contact.created" | "contact.updated" | "preference.changed" | "opportunity.stage_entered";
  state: "queued" | "running" | "done" | "paused" | "dead";
  failure: "access_changed" | "temporary" | "permanent" | "lease_expired" | null;
  attempts: number;
  generation: number;
  createdAt: string;
};

export type SupportGrant = {
  agency: string;
  id: string;
  workspace: string;
  name: string;
  email: string;
  reason: string;
  expires: string;
};
export type SupportView = { grant: SupportGrant; contacts: Contact[]; stages: Stage[] };
