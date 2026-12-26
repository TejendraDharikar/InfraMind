import type { Metadata } from "next";
import { AuthProvider } from "../lib/auth";

// Private pages; signing in and up override this.
export const metadata: Metadata = {
  title: { default: "Dashboard", template: "%s | Inframind" },
  robots: { index: false },
};

/** Every page that needs to know who is signed in, including signing in. */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return <AuthProvider>{children}</AuthProvider>;
}
