import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
import "leaflet/dist/leaflet.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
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
        className={`${geistSans.variable} ${geistMono.variable} antialiased bg-background text-foreground`}
      >
        {children}
      </body>
    </html>
  );
}
