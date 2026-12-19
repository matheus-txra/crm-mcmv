"use client";

import { createBrowserClient } from "@supabase/ssr";

/** Cliente do Supabase para componentes client (respeita RLS do usuário logado). */
export function createClient() {
  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  );
}
