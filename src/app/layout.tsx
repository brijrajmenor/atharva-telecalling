import type { Metadata, Viewport } from "next";
import { Geist_Mono, Hanken_Grotesk, Newsreader } from "next/font/google";
import { AppProviders } from "@/components/providers/app-providers";
import "./globals.css";

/*
 * Typography: Hanken Grotesk for interface text (open, warm grotesk that stays legible
 * in dense tables), Newsreader for page titles and figures (an editorial serif that gives
 * the hospitality tone), Geist Mono for IDs, prompts and code.
 */
const ui = Hanken_Grotesk({ variable: "--font-ui", subsets: ["latin"], display: "swap" });
const display = Newsreader({ variable: "--font-display", subsets: ["latin"], display: "swap", style: ["normal"] });
const code = Geist_Mono({ variable: "--font-code", subsets: ["latin"], display: "swap" });

export const metadata: Metadata = {
  title: { default: "Netcreators Voice", template: "%s · Netcreators Voice" },
  description: "Outbound AI reservation calls for hotels, powered by Sarvam voice agents.",
  robots: { index: false, follow: false },
};

export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#f8f7f3" },
    { media: "(prefers-color-scheme: dark)", color: "#141a18" },
  ],
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${ui.variable} ${display.variable} ${code.variable} h-full antialiased`}>
      <body className="min-h-full">
        <AppProviders>{children}</AppProviders>
      </body>
    </html>
  );
}
