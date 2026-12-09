// Test settings from e2e/.env (never commit that file; see .env.example).
// Values are read here only and are never printed by the tests.
import "dotenv/config";

function required(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`${name} is not set in e2e/.env (see e2e/.env.example)`);
  return value;
}

export interface Account {
  email: string;
  password: string;
}

export const env = {
  baseUrl: (process.env.E2E_BASE_URL ?? "http://localhost:3001").replace(/\/$/, ""),
  user: (): Account => ({ email: required("E2E_USER_EMAIL"), password: required("E2E_USER_PASSWORD") }),
  otherUser: (): Account => ({ email: required("E2E_OTHER_USER_EMAIL"), password: required("E2E_OTHER_USER_PASSWORD") }),
  admin: (): Account => ({ email: required("E2E_ADMIN_EMAIL"), password: required("E2E_ADMIN_PASSWORD") }),
};

/** A unique tag for data created in this run, so test data is easy to recognise ("E2E ..."). */
export const RUN = `${Date.now().toString(36)}${Math.floor(Math.random() * 1296).toString(36)}`.toUpperCase();
