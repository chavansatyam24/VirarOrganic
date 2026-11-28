export function normalizeRole(value) {
  const role = String(value || "")
    .trim()
    .toLowerCase()
    .replace(/[ _-]+/g, " ");
  if (role === "admin" || role === "administrator") return "admin";
  if (role === "sales" || role === "sales executive") return "sales";
  if (role === "customer") return "customer";
  return null;
}
