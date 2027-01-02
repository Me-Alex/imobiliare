import type { Metadata, Viewport } from "next";
import { PwaRegistrar } from "@/components/layout/pwa-registrar";
import { buildRealEstateAgentJsonLd, safeJsonLdStringify } from "@/lib/seo-jsonld";
import "./globals.css";
import "leaflet/dist/leaflet.css";

export const viewport: Viewport = {
  themeColor: "#047857",
};

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://hqsimobiliare.ro"),
  manifest: "/manifest.json",
  icons: {
    icon: [
      { url: "/favicon.svg", type: "image/svg+xml" },
      { url: "/favicon.ico", sizes: "48x48" },
      { url: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { url: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
    shortcut: ["/favicon.ico"],
    apple: [{ url: "/apple-touch-icon.png", sizes: "180x180", type: "image/png" }],
  },
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "HQS Imobiliare",
  },
  title: "HQS Imobiliare | Analiza Imobiliara Bucuresti",
  description:
    "Platforma de analiza imobiliara pentru Bucuresti. Descopera proprietati verificate, tendinte de pret si statistici de piata in timp real.",
  keywords: [
    "proprietati",
    "Bucuresti",
    "imobiliare",
    "analiza piata",
    "preturi",
    "apartamente",
    "case",
    "vile",
  ],
  authors: [{ name: "HQS Imobiliare" }],
  openGraph: {
    title: "HQS Imobiliare | Analiza Imobiliara Bucuresti",
    description:
      "Descopera proprietati verificate si tendinte de piata pentru Bucuresti.",
    type: "website",
  },
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ro" suppressHydrationWarning>
      <head>
        {/* OpenNext/esbuild can add this helper to next-themes' inline bootstrap. */}
        <script
          suppressHydrationWarning
          dangerouslySetInnerHTML={{
            __html:
              'globalThis.__name=globalThis.__name||function(target,value){try{Object.defineProperty(target,"name",{value:value,configurable:true})}catch(error){}return target};',
          }}
        />
        <script
          type="application/ld+json"
          dangerouslySetInnerHTML={{
            __html: safeJsonLdStringify(buildRealEstateAgentJsonLd()),
          }}
        />
      </head>
      <body
        className="antialiased bg-background text-foreground"
      >
        <PwaRegistrar />
        {children}
      </body>
    </html>
  );
}
