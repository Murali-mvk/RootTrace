import type { SupabaseClient } from "@supabase/supabase-js";

export {};

declare global {
  namespace Express {
    interface Request {
      user?: {
        id: string;
        name: string;
        email: string;
      };
      accessToken?: string;
      supabase?: SupabaseClient;
    }
  }
}
