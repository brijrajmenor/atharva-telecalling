"use client";

import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";
import { X, Keyboard, Search, ChevronRight, ArrowUpDown, LogIn, XCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Panel } from "@/components/app/panel";

export interface KeyboardShortcut {
  keys: string[];
  description: string;
  category?: string;
}

const DEFAULT_SHORTCUTS: KeyboardShortcut[] = [
  // Global
  { keys: ["⌘", "K"], description: "Open command palette", category: "Global" },
  { keys: ["?"], description: "Show keyboard shortcuts", category: "Global" },
  { keys: ["Escape"], description: "Close dialog / cancel", category: "Global" },

  // Navigation
  { keys: ["G", "D"], description: "Go to Dashboard", category: "Navigation" },
  { keys: ["G", "C"], description: "Go to Calls", category: "Navigation" },
  { keys: ["G", "A"], description: "Go to Campaigns", category: "Navigation" },
  { keys: ["G", "O"], description: "Go to Contacts", category: "Navigation" },
  { keys: ["G", "L"], description: "Go to Leads", category: "Navigation" },
  { keys: ["G", "F"], description: "Go to Follow-ups", category: "Navigation" },

  // Actions
  { keys: ["N"], description: "New (context-dependent)", category: "Actions" },
  { keys: ["⌘", "Enter"], description: "Submit form / save", category: "Actions" },
  { keys: ["⌘", "S"], description: "Save draft", category: "Actions" },

  // Table/List
  { keys: ["↑", "↓"], description: "Navigate rows", category: "Tables" },
  { keys: ["Enter"], description: "Open selected row", category: "Tables" },
  { keys: ["Space"], description: "Toggle row selection", category: "Tables" },
  { keys: ["⌘", "A"], description: "Select all rows", category: "Tables" },

  // Search
  { keys: ["/"], description: "Focus search", category: "Search" },
];

export function KeyboardShortcutsHelp({
  shortcuts = DEFAULT_SHORTCUTS,
  open,
  onOpenChange,
  title = "Keyboard shortcuts",
}: {
  shortcuts?: KeyboardShortcut[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title?: string;
}) {
  const [mounted, setMounted] = useState(false);

  useEffect(() => {
    setMounted(true);
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey && e.target instanceof HTMLBodyElement) {
        e.preventDefault();
        onOpenChange(true);
      }
      if (e.key === "Escape") {
        onOpenChange(false);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onOpenChange]);

  if (!mounted || !open) return null;

  // Group by category
  const categories = shortcuts.reduce((acc, shortcut) => {
    const cat = shortcut.category ?? "Other";
    if (!acc[cat]) acc[cat] = [];
    acc[cat].push(shortcut);
    return acc;
  }, {} as Record<string, KeyboardShortcut[]>);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center" role="dialog" aria-modal="true" aria-label={title}>
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => onOpenChange(false)} aria-hidden="true" />
      <Panel variant="elevated" className="w-full max-w-md animate-in fade-in-0 zoom-in-95 duration-200">
        <div className="flex items-center justify-between border-b px-4 py-3">
          <div className="flex items-center gap-2">
            <Keyboard aria-hidden className="size-5 text-primary" />
            <h2 className="text-sm font-semibold">{title}</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={() => onOpenChange(false)} aria-label="Close">
            <X aria-hidden className="size-4" />
          </Button>
        </div>
        <div className="max-h-[60vh] overflow-y-auto px-4 py-3 space-y-4">
          {Object.entries(categories).map(([category, items]) => (
            <div key={category} className="space-y-2">
              <h3 className="text-[0.7rem] font-medium text-muted-foreground uppercase tracking-wider px-2">{category}</h3>
              <dl className="space-y-1.5">
                {items.map((shortcut) => (
                  <div key={shortcut.description} className="flex items-center justify-between gap-3 px-2 py-1.5 rounded hover:bg-muted/50 transition-colors">
                    <dt className="text-sm text-foreground">{shortcut.description}</dt>
                    <dd className="flex shrink-0 items-center gap-1">
                      {shortcut.keys.map((key, i) => (
                        <kbd key={i} className={cn(
                          "px-2 py-0.5 text-[0.65rem] font-mono bg-muted border border-border rounded",
                          key.length > 1 && "min-w-[2.5rem] text-center",
                        )}>
                          {key}
                        </kbd>
                      ))}
                    </dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
        <div className="border-t px-4 py-3 text-center">
          <p className="text-[0.75rem] text-muted-foreground">
            Press <kbd className="px-1.5 py-0.5 bg-muted border border-border rounded text-[0.65rem] font-mono">?</kbd> again to close
          </p>
        </div>
      </Panel>
    </div>
  );
}

// Hook for global keyboard shortcuts help
export function useKeyboardShortcutsHelp() {
  const [open, setOpen] = useState(false);
  return { open, setOpen };
}