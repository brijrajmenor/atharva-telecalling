import { RequireRole } from "@/components/app/require-role";

export default function AgentsLayout({ children }: { children: React.ReactNode }) {
  return (
    <RequireRole
      min="admin"
      heading="AI agent"
      title="AI agent setup is admin-only"
      description="Ask an admin to change the agent or place a test call."
    >
      {children}
    </RequireRole>
  );
}
