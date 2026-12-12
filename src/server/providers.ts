import { z } from "zod";

export const provider = z.enum(["higgsfield", "scenario", "runway"]);
export type Provider = z.infer<typeof provider>;
export type Capability = "local_probe" | "send" | "sync" | "paid_render";
const demoRef = z.string().regex(/^demo-[a-zA-Z0-9_-]{5,64}$/);
const demoSecret = z.string().regex(/^demo-[a-zA-Z0-9_-]{16,128}$/);
const pair = z.strictObject({ keyId: demoRef, secret: demoSecret });
const token = z.strictObject({ apiKey: demoSecret });

type Definition = {
  id: Provider;
  name: string;
  config: z.ZodType<
    { account: string } | { project: string } | { organization: string }
  >;
  credentials: typeof pair | typeof token;
  capabilities: readonly Capability[];
};

export function providerRegistry(entries: readonly Definition[]) {
  const registered = new Map<Provider, Definition>();
  for (const entry of entries) {
    if (registered.has(entry.id))
      throw Error("Duplicate provider registration");
    registered.set(entry.id, entry);
  }
  return (id: Provider) => {
    const entry = registered.get(id);
    if (!entry) throw Error("Unknown provider");
    return entry;
  };
}

export const resolveProvider = providerRegistry([
  {
    id: "higgsfield",
    name: "Higgsfield",
    config: z.strictObject({ account: demoRef }),
    credentials: pair,
    capabilities: ["local_probe"],
  },
  {
    id: "scenario",
    name: "Scenario",
    config: z.strictObject({ project: demoRef }),
    credentials: pair,
    capabilities: ["local_probe"],
  },
  {
    id: "runway",
    name: "Runway",
    config: z.strictObject({ organization: demoRef }),
    credentials: token,
    capabilities: ["local_probe"],
  },
]);

// A successful local check never grants a transport for sending, syncing or spending.
export function canRun(id: Provider, action: Capability) {
  return (
    action === "local_probe" &&
    resolveProvider(id).capabilities.includes(action)
  );
}

export type Failure =
  | "invalid_credentials"
  | "access_denied"
  | "balance"
  | "rate_limited"
  | "unavailable"
  | "timeout"
  | "bad_response";
export type ProbeInput = { provider: Provider; offline: boolean };
export type LocalTransport = (
  input: ProbeInput,
  signal: AbortSignal,
) => Promise<{ status: number; body: Uint8Array }>;

// No URL, credential or customer content crosses the simulation boundary.
const simulate: LocalTransport = async ({ provider, offline }) => ({
  status: offline ? 503 : 200,
  body: Buffer.from(JSON.stringify({ provider, ok: true })),
});

const reply = z.strictObject({ provider, ok: z.literal(true) });

export async function boundedProbe(
  input: ProbeInput,
  transport: LocalTransport = simulate,
): Promise<Failure | null> {
  const controller = new AbortController();
  let timer: ReturnType<typeof setTimeout>;
  const deadline = new Promise<never>((_, reject) => {
    timer = setTimeout(() => {
      controller.abort();
      reject(Error("Check expired"));
    }, 750);
  });
  try {
    const { status, body } = await Promise.race([
      transport(input, controller.signal),
      deadline,
    ]);
    switch (status) {
      case 401:
        return "invalid_credentials";
      case 402:
        return "balance";
      case 403:
        return "access_denied";
      case 429:
        return "rate_limited";
      case 200: {
        if (body.byteLength > 1024) return "bad_response";
        const data = reply.safeParse(
          JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body)),
        );
        return data.success && data.data.provider === input.provider
          ? null
          : "bad_response";
      }
      default:
        return "unavailable";
    }
  } catch {
    return controller.signal.aborted ? "timeout" : "unavailable";
  } finally {
    clearTimeout(timer!);
  }
}
