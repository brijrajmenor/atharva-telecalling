"use client";

import Link from "next/link";
import { Lock } from "lucide-react";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import type { Role } from "@/lib/domain/types";
import { EmptyState } from "./empty-state";
import { PageHeader } from "./page-header";
import { Panel } from "./panel";

/**
 * Shows its children only to members with at least `min` role; everyone else gets a short
 * explanation and a way back. Used by route layouts so a typed URL is covered as well as the
 * sidebar. HotelGate renders nothing until the role is known, so there is no flash of the page.
 * This is a convenience for the interface: the API enforces the same roles on every write.
 */
export function RequireRole({
  min,
  heading,
  title,
  description,
  children,
}: {
  min: Role;
  /** Page heading shown above the message, e.g. "Settings". */
  heading: string;
  /** What the person can't do, e.g. "Only admins can open Settings". */
  title: string;
  description?: string;
  children: React.ReactNode;
}) {
  const { can } = useHotel();
  if (can(min)) return <>{children}</>;
  return (
    <div>
      <PageHeader title={heading} />
      <Panel>
        <EmptyState
          icon={Lock}
          title={title}
          description={description}
          action={
            <Button asChild size="sm" variant="outline">
              <Link href="/dashboard">Back to overview</Link>
            </Button>
          }
        />
      </Panel>
    </div>
  );
}
