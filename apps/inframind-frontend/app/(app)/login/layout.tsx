import type { Metadata } from "next";

// The page itself runs in the browser, where metadata can't be set.
export const metadata: Metadata = { 
  title: "Sign in",
  description: "Sign in to your Inframind workspace.",
  alternates: { canonical: "/login" },
  robots: { index: true },
 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
