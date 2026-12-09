import { SettingsNav } from "./settings-nav";

export default function SettingsLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="space-y-6">
      <header className="space-y-4">
        <h1 className="font-heading text-display font-medium tracking-[-0.01em] text-balance">Settings</h1>
        <SettingsNav />
      </header>
      {children}
    </div>
  );
}
