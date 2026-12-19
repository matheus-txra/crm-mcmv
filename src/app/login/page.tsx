import type { Metadata } from "next";
import Image from "next/image";
import { FormLogin } from "./form-login";

export const metadata: Metadata = { title: "Entrar" };

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string; erro?: string }>;
}) {
  const { next, erro } = await searchParams;

  return (
    <main className="flex min-h-dvh flex-col items-center justify-center bg-brand-700 px-5 py-10">
      <div className="w-full max-w-sm">
        <div className="mb-8 flex justify-center">
          <Image
            src="/brand/logo-horizontal-branco.png"
            alt="Imobiliária Prospera"
            width={518}
            height={152}
            priority
            className="h-auto w-64"
          />
        </div>

        <div className="rounded-2xl bg-white p-6 shadow-xl">
          <h1 className="text-lg font-semibold text-slate-900">Entrar no CRM</h1>
          <p className="mt-1 text-sm text-slate-500">Use o e-mail e a senha que o gestor cadastrou.</p>

          {erro === "inativo" && (
            <p className="mt-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
              Seu acesso está desativado. Fale com o gestor.
            </p>
          )}

          <FormLogin next={next ?? "/"} />
        </div>

        <p className="mt-6 text-center text-xs text-brand-200">
          Minha Casa Minha Vida · Porto Alegre e região ·{" "}
          <a href="/imobiliaria" className="underline hover:text-white">
            Site da imobiliária
          </a>
        </p>
      </div>
    </main>
  );
}
