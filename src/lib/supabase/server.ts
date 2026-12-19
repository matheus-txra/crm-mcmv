import { cache } from "react";
import { createServerClient, type CookieOptions } from "@supabase/ssr";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import type { Profile } from "@/types/database";

/** Cliente do Supabase para Server Components e Server Actions (respeita RLS). */
export async function createClient() {
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet: { name: string; value: string; options: CookieOptions }[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Chamado de um Server Component: o middleware renova a sessão.
          }
        },
      },
    }
  );
}

/**
 * Usuário logado + perfil. Redireciona para /login se não houver sessão.
 * cache(): menu e página compartilham a mesma consulta na mesma requisição.
 */
export const getUsuarioAtual = cache(async function getUsuarioAtual() {
  const supabase = await createClient();
  // getClaims confere o login localmente (sem ir ao servidor do Supabase a cada tela)
  const { data: dadosLogin } = await supabase.auth.getClaims();
  const id = dadosLogin?.claims?.sub;
  if (!id) redirect("/login");
  const user = { id, email: (dadosLogin?.claims?.email as string | undefined) ?? null };

  const { data: profile } = await supabase.from("profiles").select("*").eq("id", user.id).single();

  if (!profile || !(profile as Profile).ativo) {
    await supabase.auth.signOut();
    redirect("/login?erro=inativo");
  }

  return { supabase, user, profile: profile as Profile, isAdmin: (profile as Profile).role === "admin" };
});

