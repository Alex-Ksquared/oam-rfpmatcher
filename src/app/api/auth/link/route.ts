import { z } from "zod";
import { normalizeEmail } from "@/server/auth/access";
import { sendLoginLink } from "@/server/auth/login";
import { publicRoute } from "@/server/auth/public-route";
import { clientIp, hit } from "@/server/auth/rate-limit";

export const POST = publicRoute(z.object({ email: z.email("Enter a full email address.") }), async (body, req) => {
  hit(`link-ip:${clientIp(req)}`, 20, 15 * 60_000);
  hit(`link:${normalizeEmail(body.email)}`, 5, 15 * 60_000);
  return sendLoginLink(body.email);
});
