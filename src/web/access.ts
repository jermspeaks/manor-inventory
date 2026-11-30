import { createRemoteJWKSet, jwtVerify } from "jose";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../env";

const jwksCache = new Map<string, ReturnType<typeof createRemoteJWKSet>>();

function jwks(teamDomain: string) {
  let set = jwksCache.get(teamDomain);
  if (!set) {
    set = createRemoteJWKSet(new URL(`${teamDomain}/cdn-cgi/access/certs`));
    jwksCache.set(teamDomain, set);
  }
  return set;
}

/**
 * Verifies the Cloudflare Access JWT on every request and sets `user` to the caller's email.
 * Fails closed: if ACCESS_TEAM_DOMAIN or ACCESS_AUD is missing the app refuses to serve,
 * unless ACCESS_JWT_OPTIONAL=1 (local dev only).
 */
export const requireAccess = createMiddleware<AppEnv>(async (c, next) => {
  const { ACCESS_TEAM_DOMAIN: team, ACCESS_AUD: aud, ACCESS_JWT_OPTIONAL } = c.env;

  if (ACCESS_JWT_OPTIONAL === "1") {
    c.set("user", "dev@localhost");
    return next();
  }
  if (!team || !aud) {
    return c.text("Access is not configured", 503);
  }

  const token = c.req.header("Cf-Access-Jwt-Assertion");
  if (!token) return c.text("Unauthorized", 401);

  try {
    const issuer = team.replace(/\/$/, "");
    const { payload } = await jwtVerify(token, jwks(issuer), { issuer, audience: aud });
    c.set("user", typeof payload.email === "string" ? payload.email : "unknown");
  } catch {
    return c.text("Unauthorized", 401);
  }
  return next();
});
