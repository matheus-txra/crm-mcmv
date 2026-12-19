import type { Metadata, Viewport } from "next";
import "@fontsource-variable/inter";
import "./globals.css";

const nomeApp = process.env.NEXT_PUBLIC_APP_NAME || "CRM Prospera";

export const metadata: Metadata = {
  title: { default: nomeApp, template: `%s · ${nomeApp}` },
  description: "CRM da Imobiliária Prospera para o Minha Casa Minha Vida.",
  applicationName: nomeApp,
  manifest: "/manifest.json",
  robots: { index: false, follow: false },
  appleWebApp: {
    capable: true,
    title: nomeApp,
    statusBarStyle: "black-translucent",
  },
  formatDetection: { telephone: false },
  icons: {
    icon: [
      { url: "/favicon.ico", sizes: "any" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    apple: [{ url: "/icons/apple-touch-icon.png", sizes: "180x180" }],
  },
};

export const viewport: Viewport = {
  themeColor: "#233A30",
  width: "device-width",
  initialScale: 1,
  maximumScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="pt-BR">
      <body className="font-sans antialiased">{children}</body>
    </html>
  );
}
