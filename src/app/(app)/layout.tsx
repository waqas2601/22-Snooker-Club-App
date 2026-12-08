import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth";
import { getSettings } from "@/lib/settings";
import { AppProvider } from "@/components/shell/AppContext";
import { ToastProvider } from "@/components/ui/Toast";
import Shell from "@/components/shell/Shell";

export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const user = await getCurrentUser();
  // Signed cookie but the account is gone or disabled: clear it and go to login.
  if (!user) redirect("/api/auth/logout");
  const settings = await getSettings();
  return (
    <AppProvider user={user} settings={settings}>
      <ToastProvider>
        <Shell>{children}</Shell>
      </ToastProvider>
    </AppProvider>
  );
}
