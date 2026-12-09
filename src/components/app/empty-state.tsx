import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import * as React from "react";

const ILLUSTRATIONS = {
  default: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <circle cx="60" cy="60" r="50" stroke="currentColor" strokeWidth="1.5" strokeDasharray="8 8" />
      <path d="M60 35V55M60 65H60.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
    </svg>
  ),
  contacts: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <circle cx="60" cy="40" r="18" stroke="currentColor" strokeWidth="1.5" />
      <path d="M20 100C20 77.9086 37.9086 60 60 60C82.0914 60 100 77.9086 100 100" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="60" cy="100" r="4" fill="currentColor" />
    </svg>
  ),
  calls: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <path d="M25 60C25 40.67 40.67 25 60 25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M95 60C95 79.33 79.33 95 60 95" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="60" cy="60" r="8" stroke="currentColor" strokeWidth="2" />
      <path d="M60 52V60H68" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  campaigns: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <rect x="20" y="40" width="80" height="50" rx="4" stroke="currentColor" strokeWidth="1.5" />
      <path d="M30 60H90M30 75H90M55 40V25M65 40V25" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  leads: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <path d="M60 20L95 55L60 90L25 55L60 20Z" stroke="currentColor" strokeWidth="1.5" />
      <circle cx="60" cy="55" r="10" stroke="currentColor" strokeWidth="1.5" />
      <path d="M55 55H65M60 50V60" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
    </svg>
  ),
  followUps: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <circle cx="60" cy="60" r="35" stroke="currentColor" strokeWidth="1.5" strokeDasharray="10 10" />
      <path d="M60 35V55M60 65H60.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M85 85L95 95" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeDasharray="4 4" />
    </svg>
  ),
  search: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <circle cx="60" cy="60" r="30" stroke="currentColor" strokeWidth="1.5" />
      <path d="M85 85L95 95" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" />
      <path d="M60 35V55M60 65H60.01" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" opacity="0.4" />
    </svg>
  ),
  data: (
    <svg viewBox="0 0 120 120" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true" className="text-muted-foreground/30">
      <path d="M20 90L50 40L80 70L100 30" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
      <circle cx="50" cy="40" r="4" fill="currentColor" />
      <circle cx="80" cy="70" r="4" fill="currentColor" />
      <circle cx="100" cy="30" r="4" fill="currentColor" />
      <circle cx="20" cy="90" r="4" fill="currentColor" opacity="0.3" />
    </svg>
  ),
} as const;

type IllustrationKey = keyof typeof ILLUSTRATIONS;

const DEFAULT_COPIES: Record<IllustrationKey, { title: string; description: string }> = {
  default: {
    title: "Nothing here yet",
    description: "Get started by creating your first item.",
  },
  contacts: {
    title: "No contacts yet",
    description: "Import a CSV or add contacts manually to start calling.",
  },
  calls: {
    title: "No calls recorded",
    description: "Launch a campaign to see call activity here.",
  },
  campaigns: {
    title: "No campaigns created",
    description: "Create your first campaign to start outbound calling.",
  },
  leads: {
    title: "No leads found",
    description: "Leads appear here when calls generate interest.",
  },
  followUps: {
    title: "No follow-ups scheduled",
    description: "Follow-ups appear when calls need a callback.",
  },
  search: {
    title: "No results found",
    description: "Try adjusting your search or filters.",
  },
  data: {
    title: "No data available",
    description: "Data will appear once you have activity to report.",
  },
};

export function EmptyState({
  icon: Icon,
  illustration,
  title,
  description,
  action,
  className,
  compact,
  variant = "default",
}: {
  icon?: LucideIcon;
  illustration?: IllustrationKey | React.ReactNode;
  title?: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
  className?: string;
  compact?: boolean;
  variant?: "default" | "subtle" | "card";
}) {
  const isIllustrationKey = typeof illustration === "string" && illustration in DEFAULT_COPIES;
  const defaultCopy = isIllustrationKey ? DEFAULT_COPIES[illustration as IllustrationKey] : undefined;

  const resolvedTitle = title ?? defaultCopy?.title ?? DEFAULT_COPIES.default.title;
  const resolvedDescription = description ?? defaultCopy?.description;

  const illustrationNode = React.isValidElement(illustration)
    ? illustration
    : illustration && ILLUSTRATIONS[illustration as IllustrationKey]
    ? ILLUSTRATIONS[illustration as IllustrationKey]
    : Icon
    ? (
        <div className="mb-1 grid size-10 place-items-center rounded-md border bg-background text-muted-foreground">
          <Icon aria-hidden className="size-5" />
        </div>
      )
    : null;

  const baseClasses = "flex flex-col items-center justify-center text-center";
  const variantClasses = {
    default: compact ? "gap-2 px-4 py-8" : "gap-3 px-6 py-14",
    subtle: compact ? "gap-1.5 px-3 py-6" : "gap-2 px-4 py-10",
    card: compact ? "gap-2 px-4 py-6" : "gap-3 px-6 py-8",
  };

  return (
    <div className={cn(baseClasses, variantClasses[variant], className)}>
      {illustrationNode}
      <p className="text-sm font-medium text-foreground">{resolvedTitle}</p>
      {resolvedDescription && (
        <p className="max-w-sm text-sm text-muted-foreground leading-relaxed">
          {resolvedDescription}
        </p>
      )}
      {action && <div className="mt-3 flex flex-wrap justify-center gap-2">{action}</div>}
    </div>
  );
}
