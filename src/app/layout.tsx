import type { Metadata, Viewport } from "next";
import { GeistSans } from "geist/font/sans";
import { NavTracker } from "@/components/BackLink";
import BottomNav from "@/components/BottomNav";
import ListSync from "@/components/ListSync";
import RegisterServiceWorker from "@/components/RegisterServiceWorker";
import "./globals.css";

// Every page reads live household data: never prerender at build time
// (v1's CSV export was frozen at build time this way).
export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Grocery Tracker",
  description: "Our shopping list, what we paid, and this week's specials.",
  applicationName: "Grocery Tracker",
};

export const viewport: Viewport = {
  themeColor: "#f7f4ee",
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en-CA" className={GeistSans.variable}>
      <body className="font-sans antialiased">
        <main className="mx-auto min-h-dvh max-w-xl px-4 pt-[max(env(safe-area-inset-top),16px)] pb-28">{children}</main>
        <BottomNav />
        <NavTracker />
        <ListSync />
        <RegisterServiceWorker />
      </body>
    </html>
  );
}
