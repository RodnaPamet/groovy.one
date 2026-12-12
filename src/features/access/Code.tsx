import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { Button } from "@inflect/ui/components/ui/button";
import styles from "./access.module.css";

export default function Code({
  value,
  kind,
}: {
  value: string;
  kind: "authenticator" | "invitation";
}) {
  const [status, setStatus] = useState<"ready" | "copied" | "manual">("ready");
  const name = kind === "authenticator" ? "Setup key" : "Invitation code";
  return (
    <div className={styles.code}>
      <div>
        <strong>{name}</strong>
        <Button
          type="button"
          variant="secondary"
          aria-label={"Copy " + name.toLowerCase()}
          icon={status === "copied" ? <Check /> : <Copy />}
          onClick={async () => {
            try {
              await navigator.clipboard.writeText(value);
              setStatus("copied");
            } catch {
              setStatus("manual");
            }
          }}
        >
          {status === "copied" ? "Copied" : "Copy"}
        </Button>
      </div>
      <code
        data-testid={
          kind === "authenticator" ? "authenticator-secret" : "invitation-code"
        }
      >
        {value}
      </code>
      <span
        role="status"
        className={status === "manual" ? styles.help : "sr-only"}
      >
        {status === "manual"
          ? "Select the text above to copy it manually."
          : status === "copied"
            ? name + " copied."
            : ""}
      </span>
    </div>
  );
}
