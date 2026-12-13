import type { WorkspaceCrypto } from "./protection";

export type Point = { channel: "email" | "sms"; value: string };
export type Scope = {
  sender: "main" | "branch";
  purpose: "marketing" | "reminders";
};
export type Decision =
  "grant" | "withdraw" | "suppress" | "resolve" | "erasure";
type Coordinates = {
  id: string;
  actor_id: string;
  contact_id: string;
  revision: number;
  kind: Decision;
  created_at: Date;
};
export type PreferenceRow = Coordinates & {
  point_index: Uint8Array | null;
  payload_enc: Uint8Array;
};
type Payload = {
  target: (Scope & Point) | null;
  evidence: string;
  policy: string;
};

function address(row: Coordinates) {
  return JSON.stringify([
    row.id,
    row.actor_id,
    row.contact_id,
    row.revision,
    row.kind,
    row.created_at.toISOString(),
  ]);
}

export function pointIndex(key: WorkspaceCrypto, point: Point | null) {
  return (
    point && key.exactIndex("preference.point", point.channel, point.value)
  );
}

export function sealPreference(
  key: WorkspaceCrypto,
  row: Coordinates,
  payload: Payload,
) {
  return [
    pointIndex(key, payload.target),
    key.seal(address(row), "preference.payload", JSON.stringify(payload)),
  ];
}

export function openPreference(
  key: WorkspaceCrypto,
  row: PreferenceRow,
): Payload {
  const payload: Payload = JSON.parse(
    key.open(address(row), "preference.payload", row.payload_enc),
  );
  const index = pointIndex(key, payload.target);
  if (
    index
      ? !row.point_index || !index.equals(row.point_index)
      : row.point_index !== null
  )
    throw Error("Invalid preference index");
  return payload;
}
