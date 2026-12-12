"use client";

import { useEffect, useRef, useState } from "react";
import { Button } from "@inflect/ui/components/ui/button";
import { Card } from "@inflect/ui/components/ui/card";
import {
  ArrowRight, Check, CircleCheck, Clapperboard, Film, FlaskConical,
  Monitor, Pencil, RotateCcw, Smartphone, VolumeX,
} from "lucide-react";
import { CoffeeFrame } from "./CoffeeFrame";
import s from "./Studio.module.css";

// Illustrative amounts from the roadmap fixtures. Each run has its own sample budget.
const presets = {
  Higgsfield: {
    model: "Kling 3.0 Standard", duration: 5, format: "9:16",
    estimate: "$0.60 USD", available: "$1.00", remaining: "$0.40", Icon: Smartphone,
  },
  Scenario: {
    model: "Veo 3.1 Fast", duration: 4, format: "16:9 · 720p",
    estimate: "12 units", available: "20 units", remaining: "8 units", Icon: Monitor,
  },
} as const;

const example = {
  headline: "First Light",
  cta: "Discover the roast",
  prompt: "Slowly move toward a ceramic coffee cup as steam curls into the morning light. Keep the cup in focus against soft mountain silhouettes.",
};

const titles = {
  draft: "New video brief",
  quote: "Review estimate",
  queued: "Simulation queued",
  rendering: "Simulating render",
  importing: "Preparing review",
  review: "Review concept",
  approved: "Concept approved",
} as const;

type Stage = keyof typeof titles;
type Provider = keyof typeof presets;

const progression = {
  queued: { next: "rendering", delay: 2000, progress: 10 },
  rendering: { next: "importing", delay: 2500, progress: 55 },
  importing: { next: "review", delay: 1000, progress: 90 },
} as const;

export default function Studio({ workspaceId, workspaceName }: {
  workspaceId: string;
  workspaceName: string;
}) {
  const [brief, setBrief] = useState(example);
  const [provider, setProvider] = useState<Provider>("Higgsfield");
  const [dusk, setDusk] = useState(false);
  const [stage, setStage] = useState<Stage>("draft");
  const [notice, setNotice] = useState("");
  const [expiresAt, setExpiresAt] = useState(0);
  const title = useRef<HTMLHeadingElement>(null);
  const lastStage = useRef(stage);
  const preset = presets[provider];
  const running = stage === "queued" || stage === "rendering" || stage === "importing";
  const canQuote = !!(brief.headline.trim() && brief.cta.trim() && brief.prompt.trim());
  const palette = dusk ? "Blue hour" : "Sunrise";

  useEffect(() => {
    if (lastStage.current !== stage) {
      title.current?.focus();
      lastStage.current = stage;
    }
    if (stage === "quote") {
      const timer = window.setTimeout(() => {
        setNotice("Estimate expired. Review the brief and request another estimate.");
        setStage("draft");
      }, Math.max(0, expiresAt - Date.now()));
      return () => window.clearTimeout(timer);
    }
    if (!running) return;
    const { delay, next } = progression[stage];
    const timer = window.setTimeout(() => setStage(next), delay);
    return () => window.clearTimeout(timer);
  }, [stage, running, expiresAt]);

  function edit(message = "") {
    setNotice(message);
    setStage("draft");
  }

  function confirm() {
    if (Date.now() >= expiresAt) return edit("Estimate expired. Request another estimate.");
    setStage("queued");
  }

  return (
    <section className={s.studio} aria-labelledby="studio-title" data-workspace={workspaceId}>
      <header className={s.header}>
        <div>
          <h1 id="studio-title" tabIndex={-1} ref={title}>{titles[stage]}</h1>
          <p>{workspaceName} · Local demo only. No provider calls, charges or video files.</p>
        </div>
        <span className={s.demo}><FlaskConical size={14} /> Simulation</span>
      </header>

      <div className={s.layout} data-review={stage === "review" || stage === "approved"}>
        <Card density="none" className={s.panel}>
          {stage === "draft" ? (
            <form onSubmit={event => {
              event.preventDefault();
              if (!canQuote) return;
              setNotice("");
              setExpiresAt(Date.now() + 300_000);
              setStage("quote");
            }}>
              <div className={s.row}>
                <h2><Pencil size={16}/> Creative brief</h2>
                <Button type="button" variant="ghost" icon={<RotateCcw />} onClick={() => {
                  setBrief(example);
                  setProvider("Higgsfield");
                  setDusk(false);
                  setNotice("Example restored.");
                }}>Reset example</Button>
              </div>

              <div className={s.inputs}>
                <label>Headline
                  <input required value={brief.headline} maxLength={28}
                    onChange={event => setBrief({ ...brief, headline: event.target.value })} />
                </label>
                <label>Call to action
                  <input required value={brief.cta} maxLength={24}
                    onChange={event => setBrief({ ...brief, cta: event.target.value })} />
                </label>
              </div>
              <label>
                <span className={s.row}>Video prompt <small>{brief.prompt.length} / 1,000</small></span>
                <textarea required value={brief.prompt} maxLength={1000} rows={4}
                  onChange={event => setBrief({ ...brief, prompt: event.target.value })} />
              </label>
              <fieldset>
                <legend>Color palette</legend>
                <div className={s.swatches}>
                  {["Sunrise", "Blue hour"].map(name => (
                    <label className={s.swatch} key={name}>
                      <input type="radio" name="palette" checked={palette === name} onChange={() => setDusk(name === "Blue hour")} />
                      <span className={s.chip} data-dusk={name === "Blue hour"} /> {name}
                    </label>
                  ))}
                </div>
              </fieldset>
              <fieldset>
                <legend>Video provider</legend>
                <div className={s.providers}>
                  {(Object.keys(presets) as Provider[]).map(name => {
                    const { Icon, model, format, duration } = presets[name];
                    return (
                      <label key={name} className={s.provider}>
                        <span className={s.row}>
                          <b><Icon size={15}/>{name}</b>
                          <input type="radio" name="provider" value={name} checked={provider === name}
                            onChange={() => setProvider(name)} />
                        </span>
                        <small>{model}</small>
                        <small>{duration}s · {format}</small>
                      </label>
                    );
                  })}
                </div>
              </fieldset>
              <div className={s.actions}>
                <span role="status">{canQuote ? notice : "Fill in all three text fields."}</span>
                <Button type="submit" className={s.mainAction} disabled={!canQuote} right={<ArrowRight />}>Get estimate</Button>
              </div>
            </form>
          ) : (
            <div className={s.summary}>
              <h2><Film size={17} /> {provider} · {preset.model}</h2>
              <p>{brief.prompt}</p>
              <dl className={s.details}>
                <div><dt>Palette</dt><dd>{palette}</dd></div>
                <div><dt>Format</dt><dd>{preset.duration}s · {preset.format} · Silent</dd></div>
                <div><dt>Sample budget</dt><dd>{preset.available}</dd></div>
                <div><dt>Estimate for one clip</dt><dd>{preset.estimate}</dd></div>
                <div><dt>After this simulation</dt><dd>{preset.remaining}</dd></div>
              </dl>
              {stage === "quote" && <>
                <p>This example price is valid for five minutes. Confirm to simulate a single render.</p>
                <div className={s.actions}>
                  <Button variant="secondary" onClick={() => edit()}>Edit brief</Button>
                  <Button className={s.mainAction} icon={<Clapperboard />} onClick={confirm}>Confirm simulation</Button>
                </div>
              </>}
              {running && <>
                <progress value={progression[stage].progress} max={100} aria-label="Simulation progress" />
                <div className={s.row}>
                  <p role="status">{titles[stage]}…</p>
                  {stage === "queued" && <Button variant="secondary" onClick={() => edit("Simulation canceled. No spend.")}>Cancel simulation</Button>}
                </div>
              </>}
              {stage === "review" && <>
                <p>Check the headline, call to action and layout on the sample frame. Approval applies only to this concept.</p>
                <div className={s.actions}>
                  <Button variant="secondary" onClick={() => edit()}>Revise brief</Button>
                  <Button className={s.mainAction} icon={<Check />} onClick={() => setStage("approved")}>Approve concept</Button>
                </div>
              </>}
              {stage === "approved" && <>
                <div className={s.success}><CircleCheck size={18} /> Approved in this demo. Nothing was published.</div>
                <Button variant="secondary" icon={<Pencil />} onClick={() => edit()}>Edit as new brief</Button>
              </>}
            </div>
          )}
        </Card>

        <Card as="aside" density="none" className={s.preview}>
          <div className={s.row}>
            <h2>Sample frame</h2>
            <span className={s.meta}><VolumeX size={15} /> Silent · {preset.duration}s · {preset.format}</span>
          </div>
          <div className={s.canvas}>
            <CoffeeFrame headline={brief.headline.trim()} cta={brief.cta.trim()} dusk={dusk}
              landscape={provider === "Scenario"} />
          </div>
          <p>This illustration reflects your headline, call to action, palette and format.</p>
        </Card>
      </div>
    </section>
  );
}
