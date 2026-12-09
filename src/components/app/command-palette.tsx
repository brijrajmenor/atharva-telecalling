"use client";

import { useEffect, useRef, useState, useCallback } from "react";
import { cn } from "@/lib/utils";
import { Search, Keyboard, ChevronRight } from "lucide-react";
import { Panel } from "@/components/app/panel";

export interface CommandItem {
  id: string;
  label: string;
  description?: string;
  shortcut?: string;
  icon?: React.ReactNode;
  section?: string;
  action: () => void;
  keywords?: string[];
}

export interface CommandSection {
  id: string;
  label: string;
  items: CommandItem[];
}

function matchQuery(item: CommandItem, query: string): boolean {
  const q = query.toLowerCase().trim();
  if (!q) return true;
  const haystack = [
    item.label,
    item.description ?? "",
    item.section ?? "",
    ...(item.keywords ?? []),
  ].join(" ").toLowerCase();
  return haystack.includes(q);
}

function highlightMatch(text: string, query: string): React.ReactNode {
  const q = query.trim().toLowerCase();
  if (!q) return text;
  const parts = text.split(new RegExp(`(${q})`, "gi"));
  return (
    <span>
      {parts.map((part, i) =>
        part.toLowerCase() === q ? <mark key={i} className="bg-brass/30 px-0.5 rounded">{part}</mark> : part,
      )}
    </span>
  );
}

export function CommandPalette({
  sections,
  open,
  onOpenChange,
  placeholder = "Search commands...",
}: {
  sections: CommandSection[];
  open: boolean;
  onOpenChange: (open: boolean) => void;
  placeholder?: string;
}) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);

  // Flatten all items with their section
  const allItems = sections.flatMap((section) =>
    section.items.map((item) => ({ ...item, section: section.label, sectionId: section.id })),
  );

  const filteredItems = allItems.filter((item) => matchQuery(item, query));

  // Reset selection when query changes
  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  // Focus input on open
  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 0);
    }
  }, [open]);

  // Handle keyboard navigation
  const handleKeyDown = useCallback(
    (e: React.KeyboardEvent) => {
      switch (e.key) {
        case "Escape":
          onOpenChange(false);
          setQuery("");
          break;
        case "ArrowDown":
          e.preventDefault();
          setSelectedIndex((prev) => Math.min(prev + 1, filteredItems.length - 1));
          break;
        case "ArrowUp":
          e.preventDefault();
          setSelectedIndex((prev) => Math.max(prev - 1, 0));
          break;
        case "Enter":
          e.preventDefault();
          if (filteredItems[selectedIndex]) {
            filteredItems[selectedIndex].action();
            onOpenChange(false);
            setQuery("");
          }
          break;
      }
    },
    [filteredItems, onOpenChange, selectedIndex],
  );

  // Scroll selected item into view
  useEffect(() => {
    const selectedEl = listRef.current?.querySelector('[data-selected="true"]');
    selectedEl?.scrollIntoView({ block: "nearest" });
  }, [selectedIndex]);

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center pt-20" role="dialog" aria-modal="true" aria-label="Command palette">
      <div className="absolute inset-0 bg-background/80 backdrop-blur-sm" onClick={() => onOpenChange(false)} aria-hidden="true" />
      <Panel
        variant="elevated"
        className="w-full max-w-2xl animate-in fade-in-0 zoom-in-95 duration-200"
        style={{ boxShadow: "var(--shadow-xl)" }}
      >
        <div className="relative">
          <div className="absolute inset-y-0 left-0 flex items-center pl-3 pointer-events-none">
            <Search aria-hidden className="size-4.5 text-muted-foreground" />
          </div>
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder={placeholder}
            className="w-full h-10 pl-10 pr-4 text-sm bg-transparent border-0 outline-none placeholder:text-muted-foreground"
            autoComplete="off"
            spellCheck={false}
            aria-label="Search commands"
          />
          <div className="px-4 py-2 text-[0.7rem] text-muted-foreground uppercase tracking-wider flex items-center gap-2">
            <Keyboard aria-hidden className="size-3.5" />
            Type to search, <kbd className="px-1.5 py-0.5 bg-muted rounded text-[0.65rem] font-mono">↑↓</kbd> navigate, <kbd className="px-1.5 py-0.5 bg-muted rounded text-[0.65rem] font-mono">Enter</kbd> select
          </div>
        </div>

        <div
          ref={listRef}
          className="max-h-[50vh] overflow-y-auto"
          role="listbox"
          aria-label="Commands"
        >
          {filteredItems.length === 0 ? (
            <div className="px-4 py-8 text-center text-sm text-muted-foreground">
              No commands match "{query}"
            </div>
          ) : (
            sections.map((section) => {
              const sectionItems = filteredItems.filter((item) => item.sectionId === section.id);
              if (sectionItems.length === 0) return null;
              return (
                <div key={section.id} className="border-t first:border-0" role="group" aria-label={section.label}>
                  <div className="px-4 py-2 text-[0.7rem] font-medium text-muted-foreground uppercase tracking-wider border-b">
                    {section.label}
                  </div>
                  <div role="list">
                    {sectionItems.map((item) => {
                      const globalIndex = filteredItems.indexOf(item);
                      const isSelected = globalIndex === selectedIndex;
                      return (
                        <button
                          key={item.id}
                          type="button"
                          role="option"
                          aria-selected={isSelected}
                          data-selected={isSelected}
                          onClick={() => {
                            item.action();
                            onOpenChange(false);
                            setQuery("");
                          }}
                          onMouseEnter={() => setSelectedIndex(globalIndex)}
                          className={cn(
                            "w-full px-4 py-3 text-left transition-colors",
                            "hover:bg-accent focus:bg-accent focus:outline-none",
                            isSelected && "bg-accent",
                            "flex items-center gap-3",
                          )}
                        >
                          {item.icon && <span className="shrink-0 size-4.5 text-muted-foreground">{item.icon}</span>}
                          <div className="flex-1 min-w-0 flex flex-col gap-0.5">
                            <span className="text-sm font-medium truncate">{highlightMatch(item.label, query)}</span>
                            {item.description && (
                              <span className="text-[0.75rem] text-muted-foreground truncate">{highlightMatch(item.description, query)}</span>
                            )}
                          </div>
                          {item.shortcut && (
                            <kbd className="flex shrink-0 items-center gap-1 px-2 py-0.5 text-[0.65rem] font-mono text-muted-foreground bg-muted rounded">
                              {item.shortcut.split("+").map((k, i) => (
                                <span key={i}>{k}</span>
                              ))}
                            </kbd>
                          )}
                          <ChevronRight aria-hidden className="size-4 text-muted-foreground/50 shrink-0" />
                        </button>
                      );
                    })}
                  </div>
                </div>
              );
            })
          )}
        </div>
      </Panel>
    </div>
  );
}

// Hook for global command palette
export function useCommandPalette() {
  const [open, setOpen] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, []);

  return { open, setOpen };
}