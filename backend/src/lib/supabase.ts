import "dotenv/config";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`${name} is missing from environment configuration.`);
  }
  return value;
}

export function getSupabaseConfig() {
  return {
    url: requireEnv("SUPABASE_URL"),
    publishableKey: requireEnv("SUPABASE_PUBLISHABLE_KEY"),
    secretKey: process.env.SUPABASE_SECRET_KEY?.trim() || "",
  };
}

let cachedPublicClient: SupabaseClient | null = null;
let cachedAdminClient: SupabaseClient | null = null;

export function getSupabasePublicClient(): SupabaseClient {
  if (!cachedPublicClient) {
    const { url, publishableKey } = getSupabaseConfig();
    cachedPublicClient = createClient(url, publishableKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedPublicClient;
}

export function getSupabaseAdminClient(): SupabaseClient {
  if (!cachedAdminClient) {
    const { url, secretKey } = getSupabaseConfig();
    if (!secretKey) {
      throw new Error("SUPABASE_SECRET_KEY is missing from environment configuration.");
    }
    cachedAdminClient = createClient(url, secretKey, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });
  }
  return cachedAdminClient;
}

export function createUserSupabaseClient(accessToken: string): SupabaseClient {
  const { url, publishableKey } = getSupabaseConfig();
  return createClient(url, publishableKey, {
    global: {
      headers: {
        Authorization: `Bearer ${accessToken}`,
      },
    },
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });
}

export const EVIDENCE_BUCKET = "roottrace-evidence";

