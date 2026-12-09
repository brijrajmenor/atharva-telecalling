"use client";

import { FileSpreadsheet, Upload } from "lucide-react";
import { useId, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

/*
 * Single-file drop area adapted from the 21st.dev "File Dropzone" (@joyco): a dashed target with
 * an icon, a one-line instruction, the accepted formats and an explicit "Select file" button so
 * keyboard and screen-reader users never depend on drag and drop.
 */

export function FileDropzone({
  accept,
  acceptLabel,
  maxBytes,
  onFile,
  disabled,
  className,
}: {
  /** e.g. ".csv,text/csv" */
  accept: string;
  /** Human description of what's accepted, e.g. "CSV up to 5 MB". */
  acceptLabel: string;
  maxBytes: number;
  onFile: (file: File) => void;
  disabled?: boolean;
  className?: string;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hintId = useId();
  const errorId = useId();
  const extensions = accept
    .split(",")
    .map((a) => a.trim().toLowerCase())
    .filter((a) => a.startsWith("."));

  function take(file: File | undefined) {
    if (!file) return;
    const lower = file.name.toLowerCase();
    if (extensions.length && !extensions.some((ext) => lower.endsWith(ext))) {
      setError(`"${file.name}" isn't a supported file. Choose a ${extensions.join(" or ")} file.`);
      return;
    }
    if (file.size > maxBytes) {
      setError(`"${file.name}" is larger than ${Math.round(maxBytes / 1024 / 1024)} MB. Split it into smaller files.`);
      return;
    }
    setError(null);
    onFile(file);
  }

  return (
    <div className={className}>
      <div
        onDragEnter={(e) => {
          e.preventDefault();
          if (!disabled) setDragging(true);
        }}
        onDragOver={(e) => {
          e.preventDefault();
          if (!disabled) e.dataTransfer.dropEffect = "copy";
        }}
        onDragLeave={(e) => {
          if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragging(false);
        }}
        onDrop={(e) => {
          e.preventDefault();
          setDragging(false);
          if (!disabled) take(e.dataTransfer.files?.[0]);
        }}
        className={cn(
          "flex flex-col items-center justify-center gap-3 rounded-lg border border-dashed bg-card px-6 py-12 text-center transition-colors duration-150",
          dragging ? "border-primary bg-accent/60" : "border-border",
          error && "border-destructive/60",
          disabled && "opacity-60",
        )}
      >
        <span className="grid size-11 place-items-center rounded-full border bg-background text-muted-foreground">
          {dragging ? <Upload aria-hidden className="size-5 text-primary" /> : <FileSpreadsheet aria-hidden className="size-5" />}
        </span>
        <div className="space-y-1">
          <p className="text-sm font-medium">{dragging ? "Drop to upload" : "Drop your file here"}</p>
          <p id={hintId} className="text-xs text-muted-foreground">
            {acceptLabel}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          disabled={disabled}
          onClick={() => inputRef.current?.click()}
          aria-describedby={error ? errorId : hintId}
        >
          <Upload aria-hidden /> Select file
        </Button>
        <input
          ref={inputRef}
          type="file"
          accept={accept}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => {
            take(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
      </div>
      {error && (
        <p id={errorId} role="alert" className="mt-2 text-xs text-destructive-ink">
          {error}
        </p>
      )}
    </div>
  );
}
