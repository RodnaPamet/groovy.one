import { useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet } from "@/components/ui/sheet";
import type {
  Contact,
  ContactInput,
  ContactUpdate,
  CrmData,
} from "@/server/types";

export default function Editor({
  data,
  contact,
  close,
  save,
  readOnly,
}: {
  readOnly: boolean;
  data: CrmData;
  contact: Contact | null;
  close: () => void;
  save: (change: ContactInput | ContactUpdate) => Promise<void>;
}) {
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const opp = contact?.opportunity;
  const owners = Array.from(new Set(data.contacts.map((c) => c.owner)))
    .filter(Boolean)
    .sort();
  const sources = Array.from(new Set(data.contacts.map((c) => c.source)))
    .filter(Boolean)
    .sort();
  const heading = readOnly
    ? "Contact details"
    : contact
      ? "Edit contact"
      : "Add contact";
  return (
    <Sheet
      open
      size="md"
      title={heading}
      onOpenChange={(open) => {
        if (!open && !saving) close();
      }}
      dismissible={!saving}
    >
      <Sheet.Header
        title={heading}
        description={
          data.workspaces.find((w) => w.id === data.workspaceId)?.name
        }
      />
      <Sheet.Body>
        <form
          id="contact-form"
          onSubmit={async (e) => {
            e.preventDefault();
            if (saving || readOnly) return;
            const f = new FormData(e.currentTarget);
            const get = (k: string) => String(f.get(k) ?? "").trim();
            const fields = {
              name: get("name"),
              email: get("email"),
              phone: get("phone"),
              company: get("company"),
              owner: get("owner"),
              source: get("source"),
              title: get("title"),
              stageId: get("stage"),
              value: Number(get("value")),
              notes: get("notes"),
            };
            setError("");
            setSaving(true);
            try {
              await save(
                contact
                  ? { ...fields, id: contact.id, version: contact.version }
                  : fields,
              );
              close();
            } catch (e) {
              setError(
                e instanceof Error ? e.message : "Save failed. Try again.",
              );
              setSaving(false);
            }
          }}
        >
          <fieldset className="crm-form" disabled={readOnly}>
            <label className="wide">
              Full name
              <Input
                name="name"
                required
                maxLength={140}
                defaultValue={contact?.name}
                autoComplete="off"
              />
            </label>
            <label>
              Company
              <Input
                name="company"
                maxLength={160}
                defaultValue={contact?.company}
              />
            </label>
            <label>
              Phone
              <Input
                name="phone"
                maxLength={50}
                type="tel"
                defaultValue={contact?.phone}
              />
            </label>
            <label className="wide">
              Email
              <Input
                name="email"
                maxLength={254}
                type="email"
                defaultValue={contact?.email}
              />
            </label>
            <label>
              Owner
              <Input
                name="owner"
                maxLength={120}
                defaultValue={contact?.owner ?? owners[0]}
                list="owners"
              />
            </label>
            <label>
              Source
              <Input
                name="source"
                maxLength={100}
                defaultValue={contact?.source ?? "Website"}
                list="sources"
              />
            </label>
            <datalist id="owners">
              {owners.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </datalist>
            <datalist id="sources">
              {sources.map((n) => (
                <option key={n}>{n}</option>
              ))}
            </datalist>
            <h3 className="wide">Opportunity</h3>
            <label className="wide">
              Deal name
              <Input
                name="title"
                maxLength={200}
                defaultValue={opp?.title}
                placeholder="New opportunity"
              />
            </label>
            <label>
              Value (USD)
              <Input
                name="value"
                type="number"
                step="0.01"
                min="0"
                max="999999999.99"
                defaultValue={opp?.value ?? 0}
              />
            </label>
            <label>
              Stage
              <select name="stage" defaultValue={opp?.stageId}>
                {data.stages.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </label>
            <label className="wide">
              Notes
              <textarea
                rows={3}
                name="notes"
                maxLength={4000}
                defaultValue={contact?.notes}
              />
            </label>
            <p className="wide">
              Local demo. Use fictional contact information only.
            </p>
          </fieldset>
        </form>
      </Sheet.Body>
      <Sheet.Footer>
        {error && (
          <p role="alert" className="text-content-error text-sm">
            {error}
          </p>
        )}
        <div className="crm-actions">
          <Button
            type="button"
            disabled={saving}
            variant="secondary"
            onClick={close}
          >
            {readOnly ? "Close" : "Cancel"}
          </Button>
          {!readOnly && (
            <Button type="submit" form="contact-form" loading={saving}>
              {contact ? "Save changes" : "Create contact"}
            </Button>
          )}
        </div>
      </Sheet.Footer>
    </Sheet>
  );
}
