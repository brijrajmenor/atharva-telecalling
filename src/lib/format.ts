import { formatDistanceToNowStrict } from "date-fns";

const IST = "Asia/Kolkata";
const numberFmt = new Intl.NumberFormat("en-IN");

export function fmtNumber(n: number | undefined | null): string {
  return numberFmt.format(n ?? 0);
}

// Both digit bounds are set: some engines reject a maximum below INR's default minimum of 2.
const inrWholeFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 0, maximumFractionDigits: 0 });
const inrPaiseFmt = new Intl.NumberFormat("en-IN", { style: "currency", currency: "INR", minimumFractionDigits: 2, maximumFractionDigits: 2 });

/** Rupees in Indian grouping: "₹1,23,456" for whole rupees, "₹12.50" otherwise. */
export function fmtInr(amount: number | undefined | null): string {
  const n = amount ?? 0;
  return Number.isInteger(n) ? inrWholeFmt.format(n) : inrPaiseFmt.format(n);
}

export function fmtPercent(part: number, whole: number): string {
  if (!whole) return "—";
  const pct = (part / whole) * 100;
  return `${pct >= 10 || pct === 0 ? Math.round(pct) : pct.toFixed(1)}%`;
}

export function fmtDateTime(ts: number | string | undefined | null, timeZone = IST): string {
  if (ts === undefined || ts === null || ts === "") return "—";
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return "—";
  return new Intl.DateTimeFormat("en-IN", {
    day: "numeric",
    month: "short",
    year: d.getFullYear() === new Date().getFullYear() ? undefined : "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone,
  }).format(d);
}

export function fmtDate(value: number | string | undefined | null, timeZone = IST): string {
  if (value === undefined || value === null || value === "") return "—";
  // Plain YYYY-MM-DD dates (check-in/out) are calendar dates, not instants.
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) {
    const [y, m, d] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(
      new Date(Date.UTC(y, m - 1, d)),
    );
  }
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return String(value);
  return new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", timeZone }).format(d);
}

export function fmtTime(ts: number | undefined | null, timeZone = IST): string {
  if (!ts) return "—";
  return new Intl.DateTimeFormat("en-IN", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(ts));
}

export function fmtRelative(ts: number | undefined | null): string {
  if (!ts) return "—";
  const diff = Date.now() - ts;
  if (Math.abs(diff) < 45_000) return diff >= 0 ? "just now" : "in a moment";
  const text = formatDistanceToNowStrict(ts);
  return diff >= 0 ? `${text} ago` : `in ${text}`;
}

export function fmtDuration(sec: number | undefined | null): string {
  if (!sec || sec < 0) return "—";
  const s = Math.round(sec);
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const r = s % 60;
  if (h) return `${h}h ${m}m`;
  if (m) return `${m}m ${r.toString().padStart(2, "0")}s`;
  return `${r}s`;
}

export function initials(name: string | undefined | null): string {
  if (!name) return "?";
  const parts = name.trim().split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] ?? "") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase() || "?";
}

export function pluralize(n: number, one: string, many = `${one}s`): string {
  return `${fmtNumber(n)} ${n === 1 ? one : many}`;
}

/** Downloads rows as a CSV file (client-side; data never leaves the browser). */
export function downloadCsv(filename: string, header: string[], rows: (string | number | undefined | null)[][]) {
  const esc = (v: string | number | undefined | null) => {
    if (v === undefined || v === null) return "";
    let s = String(v);
    // Neutralise spreadsheet formula injection.
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const csv = [header, ...rows].map((r) => r.map(esc).join(",")).join("\r\n");
  const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
