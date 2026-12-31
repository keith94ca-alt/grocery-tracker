import type { Metadata, Viewport } from "next";
import localFont from "next/font/local";
import { NavTracker } from "@/components/BackLink";
import BottomNav from "@/components/BottomNav";
import ListSync from "@/components/ListSync";
import RegisterServiceWorker from "@/components/RegisterServiceWorker";
import "./globals.css";

// Self-hosted (no request to Google); the width axis is used for titles and prices.
const archivo = localFont({
  src: "../../node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2",
  variable: "--font-archivo",
  weight: "100 900",
  display: "swap",
  declarations: [{ prop: "font-stretch", value: "62% 125%" }],
});

// Every page reads live household data: never prerender at build time
// (v1's CSV export was frozen at build time this way).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Grocery Tracker",
  description: "Our shopping list, what we paid, and this week's specials.",
  applicationName: "Grocery Tracker",
};

export const viewport: Viewport = {
  themeColor: "#3d0f37",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={archivo.variable}>
      <body className="font-sans antialiased">
        <main className="mx-auto min-h-dvh max-w-xl px-4 pb-32">{children}</main>
        <BottomNav />
        <NavTracker />
        <ListSync />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
