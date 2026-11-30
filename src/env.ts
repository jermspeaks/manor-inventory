export interface Env {
  DB: D1Database;
  PHOTOS: R2Bucket;
  /** https://<team>.cloudflareaccess.com. Empty means Access is not configured. */
  ACCESS_TEAM_DOMAIN: string;
  /** The Access application's Audience (AUD) tag. */
  ACCESS_AUD: string;
  /** "1" skips JWT verification for local dev only. Never set in production. */
  ACCESS_JWT_OPTIONAL?: string;
}

export type AppEnv = {
  Bindings: Env;
  Variables: { user: string };
};
