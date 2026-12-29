import type { Metadata, Viewport } from "next";
import { Archivo, Fraunces } from "next/font/google";
import "./globals.css";
import { AuthProvider } from "@/contexts/auth-context";
import { siteUrl } from "@/lib/seo";
import { PwaManager } from "@/components/pwa-manager";

// Editorial display face for headlines/zone pages. latin-ext carries
// Romanian diacritics (ă â î ș ț); latin alone would fall back mid-word.
const fraunces = Fraunces({
  variable: "--font-fraunces",
  subsets: ["latin", "latin-ext"],
  axes: ["opsz"],
});

// Workhorse grotesque for UI. tabular numerals come from font-variant-numeric.
const archivo = Archivo({
  variable: "--font-archivo",
  subsets: ["latin", "latin-ext"],
});

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#faf6ef" },
    { media: "(prefers-color-scheme: dark)", color: "#171410" },
  ],
};

export const metadata: Metadata = {
  applicationName: "HQS Imobiliare",
  appleWebApp: { capable: true, title: "HQS Imobiliare", statusBarStyle: "default" },
  // Icon links come from the src/app/icon.tsx + apple-icon.tsx
  // conventions (runtime-rendered, no committed PNG binaries);
  // manifest icons are route handlers under src/app/icons/.
  // siteUrl() validates NEXT_PUBLIC_SITE_URL and falls back to the
  // workers.dev origin, so a malformed variable cannot crash the build.
  metadataBase: new URL(siteUrl()),
  // No root canonical here: it would be inherited by every page that
  // does not set its own. Each public route declares its canonical.
  title: "HQS Imobiliare | Proprietăți în București",
  description:
    "Proprietăți de vânzare și închiriere în București, cu zone, prețuri orientative și instrumente pentru cumpărare, vânzare și închiriere.",
  keywords: [
    "proprietăți",
    "București",
    "imobiliare",
    "analiză piață",
    "prețuri",
    "apartamente",
    "case",
    "vile",
  ],
  authors: [{ name: "HQS Imobiliare" }],
  openGraph: {
    title: "HQS Imobiliare | Proprietăți în București",
    description:
      "Descoperă proprietăți, zone și instrumente utile pentru piața imobiliară din București.",
    type: "website",
    url: "/",
    siteName: "HQS Imobiliare",
    locale: "ro_RO",
  },
  twitter: {
    card: "summary_large_image",
    title: "HQS Imobiliare | Proprietăți în București",
    description:
      "Descoperă proprietăți, zone și instrumente utile pentru piața imobiliară din București.",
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
      </head>
      <body
        className={`${fraunces.variable} ${archivo.variable} antialiased bg-background text-foreground`}
      >
        <AuthProvider>{children}</AuthProvider>
        <PwaManager />
      </body>
    </html>
  );
}
