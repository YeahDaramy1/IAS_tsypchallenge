import type { Metadata } from "next";
import "@/components/auth/auth.css";
import { LanguageSwitcher } from "@/components/i18n/LanguageSwitcher";

// Fonts come from the root layout (Geist + Geist Mono), same as the landing page.
export const metadata: Metadata = {
  title: "Connexion · MilkScan AI",
  description: "Connexion ou création de compte",
};

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div>
      <div className="fixed end-4 top-4 z-50">
        <LanguageSwitcher />
      </div>
      {children}
    </div>
  );
}
