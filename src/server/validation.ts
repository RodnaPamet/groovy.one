import { stages, workspaces } from "./fixtures";
import type { ContactInput, ContactUpdate } from "./types";

export class CrmError extends Error {
  constructor(public status: number, public code: string, message: string) {
    super(message);
  }
}

function invalid(message: string): never {
  throw new CrmError(400, "INVALID_INPUT", message);
}

export function requireWorkspace(id: string) {
  if (!workspaces.some((workspace) => workspace.id === id)) {
    throw new CrmError(404, "WORKSPACE_NOT_FOUND", "Workspace not found.");
  }
}

const limits = {
  name: 140, email: 254, phone: 50, company: 160, owner: 120, source: 100,
  notes: 4000, title: 200, stageId: 40,
};

function isTextKey(key: string): key is keyof typeof limits {
  return Object.hasOwn(limits, key);
}

export function validateContact(raw: unknown, update: true): ContactUpdate;
export function validateContact(raw: unknown, update: false): ContactInput;
export function validateContact(raw: unknown, update: boolean): ContactUpdate | ContactInput {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) invalid("Expected a contact object.");
  const input: Partial<ContactInput> = {};
  for (const [key, value] of Object.entries(raw)) {
    if (update && (key === "id" || key === "version")) continue;
    if (key === "value") {
      if (typeof value !== "number" || !Number.isFinite(value) || value < 0 ||
          value > 999999999.99 || Number(value.toFixed(2)) !== value) {
        invalid("Enter an amount between 0 and 999,999,999.99 with at most two decimal places.");
      }
      input.value = value;
    } else if (isTextKey(key)) {
      if (typeof value !== "string" || value.length > limits[key] || value.includes("\0")) {
        invalid("Invalid " + key + ". Maximum length is " + limits[key] + " characters.");
      }
      input[key] = value.trim();
    } else {
      invalid("Unexpected contact field.");
    }
  }
  if (input.email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(input.email)) {
    invalid("Enter a valid email address.");
  }
  if (input.stageId !== undefined && !stages.some((stage) => stage.id === input.stageId)) {
    invalid("Choose a valid pipeline stage.");
  }
  if (input.name === "" || (!update && !input.name)) invalid("Enter a contact name.");
  if (!update) return { ...input, name: input.name! };

  const { id, version } = raw as Record<string, unknown>;
  if (typeof id !== "string" || !/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id)) {
    invalid("Enter a valid contact ID.");
  }
  if (typeof version !== "number" || !Number.isSafeInteger(version) || version < 1) {
    invalid("A contact version is required.");
  }
  if (!Object.keys(input).length) invalid("Provide a field to update.");
  return { ...input, id, version };
}
