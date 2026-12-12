import type { ContactInput } from "./types";

// The local demo operator can open both workspaces. Replace this list with
// authenticated membership resolution before accepting non-demo data.
export const workspaces = [
  { id: "studio", name: "Forma Studio" },
  { id: "harbor", name: "Harbor Dental" },
];

export const stages = [
  { id: "new", name: "New lead" },
  { id: "qualified", name: "Qualified" },
  { id: "proposal", name: "Proposal" },
  { id: "negotiation", name: "Negotiation" },
  { id: "won", name: "Won" },
];

type Example = [name: string, company: string, title: string, value: number, stage: number, notes: string];

const studio: Example[] = [
  ["Maya Brooks", "Juniper Coffee", "Packaging refresh", 8400, 0, "Asked for samples of the new seasonal range."],
  ["Eli Morgan", "Northline", "Brand identity", 12500, 1, "Send a proposal before the next team meeting."],
  ["Nina Park", "Lumen Works", "Launch campaign", 18000, 2, "Waiting on the product photography schedule."],
  ["James Foster", "Grove & Co", "Retail design", 9200, 0, "Opening a second location in spring."],
  ["Priya Shah", "Studio Alto", "Portfolio redesign", 6400, 3, "Confirm the number of case studies."],
  ["Leo Wilson", "Kindred Goods", "Holiday campaign", 14000, 4, "Kickoff scheduled with the creative team."],
  ["Isla Moore", "Field Notes Press", "Editorial design", 4900, 1, "Needs a reusable editorial template."],
  ["Theo Clark", "Vista Bikes", "Product photography", 7200, 0, "Interested in a studio shoot."],
  ["Hana Kim", "Bloom Kitchen", "Menu and signage", 3500, 2, "Discuss the launch date with the owner."],
  ["Oscar Bell", "Beacon Labs", "Website refresh", 21500, 3, "Awaiting final sign-off from procurement."],
  ["Amara King", "Hearth Textiles", "Visual identity", 11750, 1, "Share references for a natural palette."],
  ["Lucas Hall", "Slate Audio", "Studio launch", 6500, 4, "Booked an onboarding workshop."],
  ["Lily Adams", "Petal Market", "Online store", 15900, 2, "Follow up with a migration timeline."],
  ["Henry Scott", "Sable Hotels", "Guest experience", 26300, 4, "Coordinate the first location visit."],
  ["Chloe Rivera", "Clearwater", "Packaging system", 8500, 1, "Needs artwork for three product lines."],
  ["Max Turner", "Pine Editions", "Book covers", 4600, 0, "New series arriving next quarter."],
  ["Zoe Bennett", "Orchid Media", "Motion templates", 8800, 3, "Waiting for revised scope approval."],
  ["Ari Collins", "Morrow Foods", "Brand guidelines", 13800, 2, "Review the type and illustration options."],
  ["Ella Woods", "Solstice Travel", "Booking experience", 19900, 4, "Add the onboarding brief to the project."],
  ["Jon Ellis", "Wild Fern", "Seasonal lookbook", 5500, 0, "Schedule a discovery call."],
];

const harbor: Example[] = [
  ["Emma Rose", "Lakeview", "Welcome visit", 180, 0, "Requested afternoon availability."],
  ["Ravi Kumar", "Oak Square", "Family package", 520, 1, "Confirm two appointment times."],
  ["Ada White", "Hillcrest", "Annual plan", 750, 2, "Send a plan comparison."],
  ["Miles Green", "Oak Square", "Office package", 2450, 3, "Review the revised quote."],
  ["Ivy Baker", "East Park", "Welcome visit", 180, 4, "Time confirmed."],
  ["Ken Walker", "Hillside", "Annual plan", 690, 0, "Requested a callback."],
  ["Clara Lane", "South Bay", "Family package", 840, 2, "Confirm preferred location."],
  ["Alex Stone", "Cedar Park", "Annual plan", 720, 1, "Send the renewal schedule."],
  ["Grace Reed", "Lakeview", "Group offer", 1620, 3, "Check the group discount."],
  ["Sam James", "East Park", "Welcome visit", 180, 0, "Interested in the weekend schedule."],
  ["Eva Carter", "Hillcrest", "Family package", 880, 4, "Booking completed."],
  ["Ben Miller", "North Point", "Group offer", 1860, 1, "Meet with the office manager."],
  ["Alice West", "East Park", "Annual plan", 750, 2, "Pricing sent."],
  ["Jay Cooper", "Cedar Park", "Welcome visit", 180, 0, "Prefers morning appointments."],
  ["Rosa Ford", "Lakeview", "Family package", 960, 4, "All dates confirmed."],
  ["Cora Page", "North Point", "Welcome visit", 180, 1, "Call after lunch."],
  ["Owen Nash", "South Bay", "Office package", 2100, 3, "Finalizing the schedule."],
  ["Leah Ray", "Oak Square", "Annual plan", 780, 4, "Plan confirmed."],
];

export function examples(workspaceId: string): ContactInput[] {
  const isStudio = workspaceId === "studio";
  const owners = isStudio ? ["Ava Chen", "Marcus Reed", "Sofia Diaz"] : ["Olivia Park", "Noah Martin"];
  const sources = ["Website", "Referral", "Instagram", "Google Ads", "LinkedIn"];
  return (isStudio ? studio : harbor).map(([name, company, title, value, stage, notes], i) => ({
    name, company, title, value, notes,
    phone: "+1 (202) 555-" + (100 + i + (isStudio ? 0 : 30)).toString().padStart(4, "0"),
    email: name.toLowerCase().replace(" ", ".") + "@example.com",
    owner: owners[i % owners.length],
    stageId: stages[stage].id,
    source: sources[i % sources.length],
  }));
}
