import type { Metadata } from "next";
import { Inter } from "next/font/google";
import { AuthProvider } from "./lib/auth";
import "./globals.css";
import "./styles/dashboard-grid.css";

const inter = Inter({
  variable: "--font-inter",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Inframind | AI DevOps Dashboard",
  description: "Monitor your infrastructure with AI insights, real-time metrics, and anomaly detection. A powerful DevOps control center.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased dark`}>
      <body className="min-h-full flex flex-col">
        <AuthProvider>{children}</AuthProvider>
      </body>
    </html>
  );
}
