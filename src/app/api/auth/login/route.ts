import { z } from "zod";
import { normalizeEmail } from "@/server/auth/access";
import { checkPassword, recordLogin } from "@/server/auth/login";
import { publicRoute } from "@/server/auth/public-route";
import { clearLimit, clientIp, hit } from "@/server/auth/rate-limit";
import { createSession } from "@/server/auth/session";

const WINDOW = 15 * 60_000;
export const POST = publicRoute(z.object({ email: z.email("Enter a full email address."), password: z.string().min(1, "Enter your password.").max(200) }), async (body, req) => {
  const key = `login:${normalizeEmail(body.email)}`;
  hit(`login-ip:${clientIp(req)}`, 40, WINDOW);
  hit(key, 8, WINDOW);
  const user = await checkPassword(body.email, body.password);
  clearLimit(key);
  await createSession(user.id);
  await recordLogin(user, "password");
});
