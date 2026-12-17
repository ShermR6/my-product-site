// The changes an account without a plan may still make. Used by the app's pages
// and by the /api/tracker proxy, which is the one that decides.

export function allowedWithoutPlan(method: string, path: string): boolean {
  // Someone without a plan may run a receiver (to feed) and must be able to
  // replace a device key that has been seen.
  if (path === "ground/key/rotate") return true;
  // Nobody is stuck: they can take an invite, leave, take people out, and
  // switch off alerts on their own phone.
  if (path === "org/join" || path === "org/leave") return true;
  if (path === "org/my-alerts") return method === "PUT";
  return method === "DELETE" && path.startsWith("org/");
}
