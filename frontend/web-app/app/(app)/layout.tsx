import { DashboardShell } from "@/components/DashboardShell";
import { AuthGate } from "@/components/auth/AuthGate";
import { ChatBubble } from "@/components/chat/ChatBubble";

/**
 * Application pages (ahmed_akacha's dashboard shell): sidebar + header, reserved to
 * signed-in users. The landing page, /login, /signup and /usine-3d stay outside it.
 */
export default function AppLayout({ children }: { children: React.ReactNode }) {
  return (
    <AuthGate>
      <DashboardShell>{children}</DashboardShell>
      <ChatBubble />
    </AuthGate>
  );
}
