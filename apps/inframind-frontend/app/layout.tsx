import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import { SITE } from "./lib/site";
import "./globals.css";
import "./styles/dashboard-grid.css";
import "./styles/motion.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE.url),
  title: { default: `${SITE.name} | ${SITE.title}`, template: `%s | ${SITE.name}` },
  description: SITE.description,
  applicationName: SITE.name,
  openGraph: {
    type: "website",
    siteName: SITE.name,
    title: `${SITE.name}: ${SITE.title}`,
    description: SITE.description,
    url: "/",
    locale: "en_GB",
  },
  twitter: { card: "summary_large_image" },
  appleWebApp: { capable: true, title: SITE.name, statusBarStyle: "black-translucent" },
  // Host names and readings aren't phone numbers.
  formatDetection: { telephone: false },
};

export const viewport: Viewport = {
  themeColor: SITE.color,
  colorScheme: "dark",
  viewportFit: "cover",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    // The attribute keeps page changes instant while links within a page scroll smoothly.
    <html lang="en" data-scroll-behavior="smooth" className={`${inter.variable} h-full antialiased dark`}>
      <body className="min-h-full flex flex-col">{children}</body>
    </html>
  );
}
