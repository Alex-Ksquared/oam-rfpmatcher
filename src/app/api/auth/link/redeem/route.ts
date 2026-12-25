import { z } from "zod";
import { recordLogin, redeemLoginLink } from "@/server/auth/login";
import { publicRoute } from "@/server/auth/public-route";
import { clientIp, hit } from "@/server/auth/rate-limit";
import { createSession } from "@/server/auth/session";

export const POST = publicRoute(z.object({ token: z.string().min(20).max(200) }), async ({ token }, req) => {
  hit(`redeem-ip:${clientIp(req)}`, 30, 15 * 60_000);
  const user = await redeemLoginLink(token);
  await createSession(user.id);
  await recordLogin(user, "link");
});
