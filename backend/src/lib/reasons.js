// Why an on-duty officer didn't take an emergency alert in time (lib/accountability.js).
// Kept on its own so code that only needs the list doesn't load the database.
export const REASONS = {
  busy_other_case: "I was attending another case",
  did_not_see: "I didn't see the alert",
  no_transport: "No transport, or I couldn't get there",
  outside_area: "It was outside my area",
  technical_problem: "Phone, network or app problem",
  other: "Other",
};
