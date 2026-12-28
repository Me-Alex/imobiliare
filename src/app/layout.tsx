import type { Metadata } from "next";
import { Archivo, Fraunces } from "next/font/google";
import "./globals.css";
import "leaflet/dist/leaflet.css";
import { AuthProvider } from "@/contexts/auth-context";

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

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || "https://hqs-imobiliare.floreaalexandru2002.workers.dev"),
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
      </body>
    </html>
  );
}
