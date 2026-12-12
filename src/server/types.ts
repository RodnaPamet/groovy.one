export type Agency = { id: string; name: string };
export type Workspace = { agencyId: string; id: string; name: string; agency: string; role: "admin" | "editor" | "viewer" };
export type Session = { agencies: Agency[]; id: string; email: string; workspaces: Workspace[] };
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
