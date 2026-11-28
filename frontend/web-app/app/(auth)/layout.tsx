import type { Metadata } from "next";
import "@/components/auth/auth.css";
import { Plus_Jakarta_Sans, Space_Grotesk } from "next/font/google";

const heading = Space_Grotesk({ variable: "--font-heading", subsets: ["latin"], weight: ["600", "700"] });
const body = Plus_Jakarta_Sans({ variable: "--font-body", subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Sign in · IAS TSYP Challenge",
  description: "Sign in or create your account",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${heading.variable} ${body.variable}`}>{children}</div>;
}
