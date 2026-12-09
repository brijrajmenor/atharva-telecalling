import { RequireRole } from "@/components/app/require-role";
import { SettingsNav } from "./settings-nav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole
      min="admin"
      heading="Settings"
      title="Only admins can open Settings"
      description="Ask an admin at your property if something here needs to change."
    >
      <div className="space-y-6">
        <header className="space-y-4">
          <h1 className="font-heading text-display font-medium tracking-[-0.01em] text-balance">Settings</h1>
          <SettingsNav />
        </header>
        {children}
      </div>
    </RequireRole>
  );
}
