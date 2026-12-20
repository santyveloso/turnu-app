import "server-only";
import { headers } from "next/headers";

export const DEMO_USER_ID = "95ae6528-46dd-4b6d-9617-abc1592f533a";

export async function canEnterDemo() {
  if (process.env.NODE_ENV !== "development") return false;
  const requestHeaders = await headers();
  const host = requestHeaders.get("x-forwarded-host") ?? requestHeaders.get("host") ?? "";
  return /^(localhost|127\.0\.0\.1|\[::1\])(?::\d+)?$/i.test(host);
}
