import type { Metadata } from "next";

// The page itself runs in the browser, where metadata can't be set.
export const metadata: Metadata = { 
  title: "Create an account",
  description: "Create a free Inframind account and connect your first Linux server with one command.",
  alternates: { canonical: "/register" },
  robots: { index: true },
 };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
