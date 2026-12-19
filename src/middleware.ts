import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/middleware";

export async function middleware(request: NextRequest) {
  return updateSession(request);
}

export const config = {
  // Não passa pelo login: APIs (webhooks/cron), arquivos do Next, PWA e imagens.
  matcher: [
    "/((?!api/|_next/static|_next/image|favicon.ico|manifest.json|sw.js|icons/|brand/|.*\\.(?:png|jpg|jpeg|svg|webp|ico)$).*)",
  ],
};
