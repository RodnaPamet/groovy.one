import { Button } from "@inflect/ui/components/ui/button";
import type { Settings } from "./schema";
import s from "./Forms.module.css";
export function Coverage({
  settings,
  busy,
  save,
}: {
  settings: Settings;
  busy: boolean;
  save: (data: object) => void;
}) {
  return (
    <details className={s.entry}>
      <summary>Assignment settings</summary>
      <form
        className={s.entry}
        key={settings.revision}
        onSubmit={(event) => {
          event.preventDefault();
          const data = new FormData(event.currentTarget);
          save({
            revision: settings.revision,
            roster: data.getAll("rep"),
            start: Number(data.get("start")),
            end: Number(data.get("end")),
            minutes: Number(data.get("minutes")),
          });
        }}
      >
        <p>
          Daily coverage in {settings.zone}. Use 0 to 24 for all hours. Outside
          coverage or with no available rep, inquiries stay in the manager
          inbox.
        </p>
        <label>
          Start hour
          <input
            type="number"
            min={0}
            max={23}
            name="start"
            defaultValue={settings.start}
            required
          />
        </label>
        <label>
          End hour
          <input
            type="number"
            min={1}
            max={24}
            name="end"
            defaultValue={settings.end}
            required
          />
        </label>
        <label>
          Response target in minutes
          <input
            type="number"
            min={1}
            max={1440}
            name="minutes"
            defaultValue={settings.minutes}
            required
          />
        </label>
        <fieldset>
          <legend>Round-robin roster</legend>
          {Object.entries(settings.people).map(([id, name]) => (
            <label key={id} className={s.check}>
              <input
                type="checkbox"
                name="rep"
                value={id}
                defaultChecked={settings.roster.includes(id)}
              />
              {name}
            </label>
          ))}
        </fieldset>
        <Button type="submit" disabled={busy}>
          Save assignment settings
        </Button>
      </form>
    </details>
  );
}
