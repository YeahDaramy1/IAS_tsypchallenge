import type { Metadata } from "next";
import "@/components/auth/auth.css";

// Fonts come from the root layout (Geist + Geist Mono), same as the landing page.
export const metadata: Metadata = {
  title: "Sign in · IAS TSYP Challenge",
  description: "Sign in or create your account",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div>{children}</div>;
}
