// Fixed Runway API surface. The server supplies the transport after claiming a grant.
const root = "https://api.dev.runwayml.com/v1/";
const uuid = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

export function gen45(promptText) {
  if (
    typeof promptText !== "string" ||
    !promptText.trim() ||
    promptText.length > 1000
  )
    throw Error("invalid brief");
  return { model: "gen4.5", promptText, ratio: "1280:720", duration: 5 };
}

export function runway(apiKey, transport) {
  if (typeof apiKey !== "string" || !/^[!-~]+$/.test(apiKey))
    throw Error("invalid credentials");

  async function call(path, body) {
    try {
      const response = await transport(root + path, {
        method: body ? "POST" : "GET",
        cache: "no-store",
        redirect: "error",
        signal: AbortSignal.timeout(30000),
        headers: {
          Authorization: "Bearer " + apiKey,
          "X-Runway-Version": "2024-11-06",
          "Content-Type": "application/json",
        },
        body: body && JSON.stringify(body),
      });
      if (!response.ok) throw Error();
      return await response.json();
    } catch {
      throw Error("Runway response unavailable");
    }
  }

  return {
    async submit(prompt) {
      const body = gen45(prompt);
      try {
        const { id } = await call("text_to_video", body);
        if (typeof id !== "string" || !uuid.test(id)) throw Error();
        return { state: "running", id };
      } catch {
        // No documented idempotent retry. Keep the reservation even on timeout.
        return { state: "unknown" };
      }
    },
    async poll(id) {
      if (typeof id !== "string" || !uuid.test(id)) throw Error("invalid task");
      const data = await call("tasks/" + id);
      if (data?.id !== id) throw Error("task mismatch");
      switch (data.status) {
        case "PENDING":
        case "THROTTLED":
        case "RUNNING":
          return "running";
        case "CANCELLED":
          return "canceled";
        case "FAILED":
          return "failed";
        case "SUCCEEDED": {
          const output = data.output;
          if (
            !Array.isArray(output) ||
            output.length !== 1 ||
            typeof output[0] !== "string"
          )
            throw Error("review outputs");
          const source = URL.parse(output[0]);
          if (
            source?.protocol !== "https:" ||
            source.username ||
            source.password
          )
            throw Error("invalid output");
          // Never forward signed media locators to the browser or fetch arbitrary URLs.
          return "succeeded";
        }
        default:
          throw Error("unexpected state");
      }
    },
  };
}
