import type { Metadata } from "next";

// The page itself runs in the browser, where metadata can't be set.
export const metadata: Metadata = { title: "Choose a new password" };

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
