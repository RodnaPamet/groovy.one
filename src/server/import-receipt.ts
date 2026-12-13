import type { WorkspaceCrypto } from "./protection";

export type Decision = "created" | "linked" | "rejected";
export type Entry = {
  id: string;
  actor_id: string;
  ordinal: number;
  decision: Decision;
  contact_id: string | null;
  contact_version: number | null;
  batch_index: Uint8Array;
  alias_index: Uint8Array | null;
  receipt_enc: Uint8Array;
};
type Receipt = {
  batch: string;
  source: string;
  external: string;
  reason: string;
};

export function aliasIndex(
  key: WorkspaceCrypto,
  source: string,
  external: string,
) {
  return external ? key.exactIndex("import.alias", source, external) : null;
}

function address(
  row: Omit<Entry, "batch_index" | "alias_index" | "receipt_enc">,
) {
  return JSON.stringify([
    row.id,
    row.actor_id,
    row.ordinal,
    row.decision,
    row.contact_id,
    row.contact_version,
  ]);
}

export function sealReceipt(
  key: WorkspaceCrypto,
  row: Parameters<typeof address>[0],
  receipt: Receipt,
) {
  return [
    key.exactIndex("import.batch", receipt.batch),
    aliasIndex(key, receipt.source, receipt.external),
    key.seal(address(row), "import.receipt", JSON.stringify(receipt)),
  ];
}

export function openReceipt(key: WorkspaceCrypto, row: Entry): Receipt {
  const receipt: Receipt = JSON.parse(
    key.open(address(row), "import.receipt", row.receipt_enc),
  );
  const alias = aliasIndex(key, receipt.source, receipt.external);
  if (
    !key.exactIndex("import.batch", receipt.batch).equals(row.batch_index) ||
    (alias
      ? !row.alias_index || !alias.equals(row.alias_index)
      : row.alias_index !== null)
  )
    throw Error("Invalid import receipt indexes");
  return receipt;
}
