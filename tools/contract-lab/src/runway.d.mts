export function gen45(promptText: string): {
  model: "gen4.5";
  promptText: string;
  ratio: "1280:720";
  duration: 5;
};
export function runway(
  apiKey: string,
  transport: typeof fetch,
): {
  submit(
    prompt: string,
  ): Promise<{ state: "running"; id: string } | { state: "unknown" }>;
  poll(id: string): Promise<"running" | "failed" | "canceled" | "succeeded">;
};
