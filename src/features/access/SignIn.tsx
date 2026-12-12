"use client";

import { useRef, useState, type FormEvent } from "react";
import { ArrowLeft, ArrowRight, KeyRound } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import { Input } from "@/components/ui/input";
import Code from "./Code";
import { AccessError, messageFor, request } from "./request";
import styles from "./access.module.css";

type Setup =
  | {
      email: null;
      secret: string;
      setup: "initial" | "agency" | "upgrade" | "support";
    }
  | { email: string; secret: null };
type Step =
  { mode: "login" | "prepare" } | ({ mode: "register"; code: string } & Setup);

function Brand() {
  return (
    <div className={styles.brand}>
      <svg width="35" height="35" viewBox="0 0 40 40" aria-hidden="true">
        <g
          fill="none"
          stroke="currentColor"
          strokeWidth="4.6"
          strokeLinecap="round"
        >
          <path d="M32 11a15 15 0 1 0 2 15" />
          <path d="M26 16a7 7 0 1 0 1 8" />
          <path d="M20 20h15" />
        </g>
      </svg>
      <span>
        groovy<span>.one</span>
      </span>
    </div>
  );
}

// Concentric grooves echo the mark. The artwork contains no account data.
function Grooves() {
  return (
    <svg
      className={styles.art}
      viewBox="0 0 480 580"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <circle cx="294" cy="219" r="141" fill="#ffbb51" />
      {[
        "#ca4223",
        "#ed5626",
        "#fc7836",
        "#ff9748",
        "#ffb65c",
        "#ffce7f",
        "#ffe1aa",
        "#ffebc5",
      ].map((color, i) => {
        const y = 366 + i * 18;
        return (
          <path
            key={color}
            stroke={color}
            strokeWidth="15"
            d={`M-12 ${y} H70 C180 ${y} 182 ${y - 149} 304 ${y - 149} H496`}
          />
        );
      })}
      <path
        d="M90 140V76M58 108H122M76 94L104 122M76 122L104 94"
        stroke="#ffe8b9"
        strokeWidth="2"
      />
      <circle cx="128" cy="69" r="4" fill="#ffe8b9" />
      <path
        d="M382 465V407M353 436H411M371 425L393 447M371 447L393 425"
        stroke="#ffe8b9"
        strokeWidth="2"
      />
      <circle cx="328" cy="470" r="5" fill="#ffe8b9" />
    </svg>
  );
}

function WorkspaceFields({ initial }: { initial: boolean }) {
  const [sample, setSample] = useState(false);
  return (
    <div className={styles.workspaceFields}>
      <div className={styles.names} hidden={sample}>
        <div>
          <label htmlFor="access-agency">Agency name</label>
          <Input
            id="access-agency"
            name="agencyName"
            autoComplete="organization"
            maxLength={80}
            pattern={String.raw`.*\S.*`}
            title="Enter the name of your agency."
            disabled={sample}
            required
          />
        </div>
        <div>
          <label htmlFor="access-client">Client name</label>
          <Input
            id="access-client"
            name="clientName"
            autoComplete="off"
            maxLength={80}
            pattern={String.raw`.*\S.*`}
            title="Enter the name of your first client."
            disabled={sample}
            required
          />
        </div>
      </div>
      {initial && (
        <div>
          <label className={styles.sample}>
            <input
              name="sample"
              type="checkbox"
              checked={sample}
              onChange={(event) => setSample(event.target.checked)}
              aria-describedby="sample-hint"
            />
            Include sample clients
          </label>
          <p id="sample-hint" className={styles.help}>
            Create a demo agency with two fictional clients.
          </p>
        </div>
      )}
    </div>
  );
}

export default function SignIn({ onSuccess }: { onSuccess: () => void }) {
  const [step, setStep] = useState<Step>({ mode: "login" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const heading = useRef<HTMLHeadingElement>(null);
  const otpField = useRef<HTMLInputElement>(null);
  const login = step.mode === "login";
  const prepare = step.mode === "prepare";
  const owner = step.mode === "register" && step.email === null;
  const onboarding =
    owner && step.setup !== "upgrade" && step.setup !== "support";

  function changeStep(next: Step) {
    setStep(next);
    setError("");
    requestAnimationFrame(() => heading.current?.focus());
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    const fields = new FormData(event.currentTarget);
    const get = (name: string) => String(fields.get(name) ?? "");
    setBusy(true);
    setError("");
    try {
      if (step.mode === "prepare") {
        const code = get("code").trim();
        const result = await request<Setup>("/api/session", {
          action: "prepare",
          code,
        });
        if (
          result.email === null &&
          result.secret &&
          ["initial", "agency", "upgrade", "support"].includes(result.setup)
        ) {
          changeStep({
            mode: "register",
            email: null,
            secret: result.secret,
            setup: result.setup,
            code,
          });
        } else if (result.email && result.secret === null) {
          changeStep({
            mode: "register",
            email: result.email,
            secret: null,
            code,
          });
        } else {
          setError("This code could not be verified. Request a new code.");
        }
        return;
      }
      const otp = get("otp").trim();
      const workspace = onboarding
        ? step.setup === "initial" && fields.has("sample")
          ? { sample: true }
          : {
              agencyName: get("agencyName").trim(),
              clientName: get("clientName").trim(),
            }
        : {};
      await request("/api/session", {
        action: step.mode,
        ...(step.mode === "register" && { code: step.code }),
        email: get("email").trim(),
        password: get("password"),
        ...(otp && { otp }),
        ...workspace,
      });
      onSuccess();
    } catch (reason) {
      setError(messageFor(reason));
      if (
        reason instanceof AccessError &&
        reason.code === "INVALID_TOTP" &&
        otpField.current
      ) {
        otpField.current.focus();
        otpField.current.select();
      }
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className={styles.page}>
      <div className={styles.panel} data-onboarding={onboarding}>
        <div className={styles.poster}>
          <Brand />
          <Grooves />
        </div>
        <div className={styles.content}>
          <h1 tabIndex={-1} ref={heading}>
            {login
              ? "Sign in"
              : prepare
                ? "Set up your account"
                : owner
                  ? step.setup === "support"
                    ? "Set up your support account"
                    : "Set up your owner account"
                  : "Join your team"}
          </h1>
          <p>
            {login
              ? "Enter your details to open your workspace."
              : prepare
                ? "Enter the one-time code from your administrator or the setup command."
                : onboarding
                  ? "Name your agency and first client, then secure your account."
                  : owner
                    ? "Choose a password and connect an authenticator app."
                    : "Set a password for the email on your invitation."}
          </p>
          <form
            method="post"
            key={step.mode}
            className={styles.form}
            onSubmit={submit}
            aria-busy={busy}
          >
            {prepare ? (
              <div>
                <label htmlFor="access-code">Setup or invitation code</label>
                <Input
                  name="code"
                  id="access-code"
                  maxLength={128}
                  autoComplete="off"
                  autoCapitalize="none"
                  spellCheck={false}
                  required
                />
              </div>
            ) : (
              <>
                <div className={styles.fieldGroup}>
                  {onboarding && (
                    <WorkspaceFields initial={step.setup === "initial"} />
                  )}
                  <div>
                    <label htmlFor="access-email">Email</label>
                    <Input
                      id="access-email"
                      name="email"
                      type="email"
                      autoComplete="username"
                      readOnly={step.mode === "register" && !!step.email}
                      defaultValue={
                        step.mode === "register" ? (step.email ?? "") : ""
                      }
                      maxLength={254}
                      required
                    />
                  </div>
                  <div>
                    <label htmlFor="access-password">
                      {login ? "Password" : "New password"}
                    </label>
                    <Input
                      id="access-password"
                      name="password"
                      type="password"
                      autoComplete={login ? "current-password" : "new-password"}
                      minLength={login ? undefined : 12}
                      maxLength={128}
                      description={
                        login ? undefined : "Use 12 to 128 characters."
                      }
                      required
                    />
                  </div>
                </div>
                {(owner || login) && (
                  <div className={styles.fieldGroup}>
                    {step.mode === "register" && step.secret && (
                      <div>
                        {onboarding && (
                          <h2 className={styles.security}>Authenticator app</h2>
                        )}
                        <p className={styles.instructions}>
                          In your authenticator app, add a time-based account
                          for Groovy.one. Enter this private key and use six
                          digits with a 30-second interval.
                        </p>
                        <Code kind="authenticator" value={step.secret} />
                      </div>
                    )}
                    <div>
                      <div className={styles.labelRow}>
                        <label htmlFor="access-otp">Authenticator code</label>
                        {login && <span id="access-otp-hint">If enabled</span>}
                      </div>
                      <Input
                        ref={otpField}
                        id="access-otp"
                        name="otp"
                        type="text"
                        aria-describedby={login ? "access-otp-hint" : undefined}
                        inputMode="numeric"
                        pattern="[0-9]{6}"
                        autoComplete="one-time-code"
                        placeholder="6 digits"
                        maxLength={6}
                        required={owner}
                      />
                    </div>
                  </div>
                )}
              </>
            )}
            {error && (
              <p className={styles.error} role="alert">
                {error}
              </p>
            )}
            <Button
              className={styles.submit}
              type="submit"
              disabled={busy}
              loading={busy}
              right={<ArrowRight />}
            >
              {login ? "Sign in" : prepare ? "Continue" : "Create account"}
            </Button>
          </form>
          <div className={styles.alternate}>
            <button
              type="button"
              disabled={busy}
              onClick={() => changeStep({ mode: login ? "prepare" : "login" })}
            >
              {login ? (
                <KeyRound size={15} aria-hidden />
              ) : (
                <ArrowLeft size={15} aria-hidden />
              )}
              {login ? "Use a setup or invitation code" : "Back to sign in"}
            </button>
          </div>
        </div>
      </div>
    </main>
  );
}
