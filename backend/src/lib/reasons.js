// Why an on-duty officer didn't take an emergency alert in time (lib/accountability.js), and how
// long they have. Kept on its own so code that only needs these doesn't load the database.

// Minutes an emergency may stay unclaimed before it escalates (and on-duty officers count as missed).
export const CLAIM_MINUTES = Number(process.env.ESCALATION_MINUTES) || 10;

export const REASONS = {
  busy_other_case: "I was attending another case",
  did_not_see: "I didn't see the alert",
  no_transport: "No transport, or I couldn't get there",
  outside_area: "It was outside my area",
  technical_problem: "Phone, network or app problem",
  other: "Other",
};
