import { Monitor, Smartphone, Video } from "lucide-react";
import type { Provider } from "@/server/providers";

type Preset = {
  name: string;
  target: "account" | "project" | "organization";
  model: string;
  duration: number;
  format: string;
  estimate: string;
  available: string;
  remaining: string;
  Icon: typeof Video;
};

// Independent sample budgets. A Studio preset never grants provider access.
export const presets = {
  higgsfield: {
    name: "Higgsfield",
    target: "account",
    model: "Kling 3.0 Standard",
    duration: 5,
    format: "9:16",
    estimate: "$0.60 USD",
    available: "$1.00",
    remaining: "$0.40",
    Icon: Smartphone,
  },
  scenario: {
    name: "Scenario",
    target: "project",
    model: "Veo 3.1 Fast",
    duration: 4,
    format: "16:9 · 720p",
    estimate: "12 units",
    available: "20 units",
    remaining: "8 units",
    Icon: Monitor,
  },
  runway: {
    name: "Runway",
    target: "organization",
    model: "Gen-4.5",
    duration: 5,
    format: "16:9 · 720p",
    estimate: "60 Runway credits",
    available: "100 credits",
    remaining: "40 credits",
    Icon: Video,
  },
} as const satisfies Record<Provider, Preset>;
