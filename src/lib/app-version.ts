/** Identifies the live deployment: Vercel's deployment id or commit, or "dev" locally. */
export const APP_VERSION =
  process.env.VERCEL_DEPLOYMENT_ID || process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 12) || process.env.NODE_ENV || "dev";
