"use client";

import Link from "next/link";
import { CircleCheck, LoaderCircle, Rocket, TriangleAlert } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { Notice } from "@/components/app/notice";
import { useHotel } from "@/components/providers/hotel-provider";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Progress } from "@/components/ui/progress";
import { api, ApiError, errorMessage } from "@/lib/api-client";
import type { CampaignStatus } from "@/lib/domain/types";
import { fmtDateTime, fmtNumber } from "@/lib/format";

/** Mirrors LaunchProgressResult from the server. */
interface LaunchProgress {
  status: CampaignStatus;
  totalBatches: number;
  nextBatch: number;
  queued: number;
  uploaded: number;
  skipped: number;
  excluded?: number;
  startsAt: string;
  done: boolean;
}

type Phase = "confirm" | "preparing" | "uploading" | "done" | "error";

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Posts batches until the server reports the cohort done. Returns false if cancelled first.
 * Plain async code outside React: progress reaches the dialog only through `onProgress`.
 */
async function sendBatches(url: string, isCancelled: () => boolean, onProgress: (p: LaunchProgress) => void): Promise<boolean> {
  let busyRetries = 0;
  for (;;) {
    if (isCancelled()) return false;
    try {
      const next = await api<LaunchProgress>(url, { method: "POST" });
      onProgress(next);
      busyRetries = 0;
      if (next.done) return true;
    } catch (e) {
      // Another tab or a retried request holds this batch's lock; it expires within 90 seconds.
      if (e instanceof ApiError && e.status === 409 && /in progress/i.test(e.message) && busyRetries < 12) {
        busyRetries += 1;
        await sleep(8_000);
        continue;
      }
      throw e;
    }
  }
}

/**
 * Launch runs as one short request that creates the Sarvam campaign, then one request per batch
 * of 500 guests, so every request stays short (well under common 60-second host limits). The loop
 * lives in the browser; if the tab closes, "Continue upload" on the campaign picks up where it
 * stopped.
 */
export function LaunchDialog({
  open,
  onOpenChange,
  apiBase,
  campaignId,
  resume,
  eligibleCount,
  blockers,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  apiBase: string;
  campaignId: string;
  /** Skip the confirm step and continue an upload that was interrupted. */
  resume: boolean;
  eligibleCount: number;
  /** Reasons the campaign can't launch; shown instead of the launch button. */
  blockers: React.ReactNode[];
}) {
  const admin = useHotel().can("admin");
  const [phase, setPhase] = useState<Phase>("confirm");
  const [progress, setProgress] = useState<LaunchProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const running = phase === "preparing" || phase === "uploading";
  const cancelled = useRef(false);

  const batchUrl = `${apiBase}/campaigns/${campaignId}/launch/batch`;

  const fail = useCallback((e: unknown) => {
    setError(errorMessage(e));
    setPhase("error");
  }, []);

  /** Button handler: prepare the cohort (first launch) or pick up an interrupted upload. */
  async function run(mode: "launch" | "resume") {
    setError(null);
    try {
      if (mode === "launch") {
        setPhase("preparing");
        const prepared = await api<LaunchProgress>(`${apiBase}/campaigns/${campaignId}/launch`, { method: "POST" });
        setProgress(prepared);
      }
      setPhase("uploading");
      if (await sendBatches(batchUrl, () => cancelled.current, setProgress)) setPhase("done");
    } catch (e) {
      fail(e);
    }
  }

  // Reset when the dialog opens, during render rather than in an effect, so the first painted
  // frame already shows the right step instead of flashing the previous run's result.
  const [shownOpen, setShownOpen] = useState(false);
  if (open !== shownOpen) {
    setShownOpen(open);
    if (open) {
      setProgress(null);
      setError(null);
      setPhase(resume ? "uploading" : "confirm");
    }
  }

  // The effect only starts (or stops) the upload loop, the external work it syncs with. The
  // "uploading" step was already rendered above, so state changes only as batches settle.
  useEffect(() => {
    if (!open) return;
    cancelled.current = false;
    if (resume) {
      sendBatches(batchUrl, () => cancelled.current, setProgress).then((done) => {
        if (done) setPhase("done");
      }, fail);
    }
    return () => {
      cancelled.current = true;
    };
  }, [open, resume, batchUrl, fail]);

  useEffect(() => {
    if (!running) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [running]);

  const pct = progress?.queued ? Math.round(((progress.uploaded + progress.skipped) / progress.queued) * 100) : 0;

  return (
    <Dialog open={open} onOpenChange={(v) => !running && onOpenChange(v)}>
      <DialogContent
        className="sm:max-w-lg"
        showCloseButton={!running}
        onEscapeKeyDown={(e) => running && e.preventDefault()}
        onInteractOutside={(e) => running && e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>
            {phase === "confirm" && "Launch this campaign?"}
            {phase === "preparing" && "Creating the campaign in Sarvam…"}
            {phase === "uploading" && "Uploading guests to Sarvam…"}
            {phase === "done" && "Campaign launched"}
            {phase === "error" && "The launch didn't finish"}
          </DialogTitle>
          <DialogDescription asChild>
            <div className="text-sm text-muted-foreground">
              {phase === "confirm" &&
                (blockers.length
                  ? "Resolve these first. Nothing has been sent to Sarvam."
                  : `Sarvam will call ${fmtNumber(eligibleCount)} eligible ${eligibleCount === 1 ? "guest" : "guests"} within the schedule and calling hours you set. Eligibility is checked again for every guest as they're uploaded.`)}
              {running && "Keep this tab open until the upload finishes. If it closes, you can continue from the campaign page."}
              {phase === "done" && progress && (
                <>
                  {fmtNumber(progress.uploaded)} {progress.uploaded === 1 ? "guest is" : "guests are"} queued. Calling starts{" "}
                  {fmtDateTime(progress.startsAt)} IST, within your calling hours.
                </>
              )}
              {phase === "error" && "Guests already uploaded stay queued. You can retry from where it stopped."}
            </div>
          </DialogDescription>
        </DialogHeader>

        {phase === "confirm" && blockers.length > 0 && (
          <ul className="space-y-2">
            {blockers.map((b, i) => (
              <li key={i}>
                <Notice tone="warning">{b}</Notice>
              </li>
            ))}
          </ul>
        )}
        {phase === "confirm" && blockers.length > 0 && !admin && (
          <p className="text-xs text-muted-foreground">An admin handles calling, compliance and AI agent setup.</p>
        )}

        {phase === "confirm" && !blockers.length && (
          <ul className="space-y-1.5 text-sm">
            <li className="flex gap-2">
              <span aria-hidden className="mt-2 h-px w-3 shrink-0 bg-muted-foreground" />
              The start time can&apos;t be changed after launch (a Sarvam limit). Pause or stop are available any time.
            </li>
            <li className="flex gap-2">
              <span aria-hidden className="mt-2 h-px w-3 shrink-0 bg-muted-foreground" />
              The agent introduces itself as an AI assistant and offers an opt-out on every call.
            </li>
          </ul>
        )}

        {(running || phase === "done" || (phase === "error" && progress)) && progress && (
          <div className="space-y-2" aria-live="polite">
            <Progress value={phase === "done" ? 100 : pct} aria-label="Upload progress" />
            <p className="flex justify-between text-xs text-muted-foreground tabular-nums">
              <span>
                Batch {Math.min(progress.nextBatch + (phase === "done" ? 0 : 1), progress.totalBatches)} of {progress.totalBatches}
              </span>
              <span>
                {fmtNumber(progress.uploaded)} uploaded
                {progress.skipped > 0 && ` · ${fmtNumber(progress.skipped)} skipped (no longer eligible)`}
              </span>
            </p>
          </div>
        )}
        {phase === "preparing" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground">
            <LoaderCircle aria-hidden className="size-4 animate-spin" /> Checking calling gates and creating the Sarvam campaign
          </p>
        )}

        {phase === "error" && error && (
          <Notice tone="danger" icon={TriangleAlert}>
            {error}
          </Notice>
        )}
        {phase === "done" && (
          <p className="flex items-center gap-2 text-sm text-success-ink">
            <CircleCheck aria-hidden className="size-4" /> Results appear in Call history as Sarvam reports each call.
          </p>
        )}

        <DialogFooter>
          {phase === "confirm" && (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Cancel
              </Button>
              {blockers.length ? (
                // Settings is admin-only; others get the note under the blockers instead.
                admin && (
                  <Button asChild variant="outline">
                    <Link href="/settings/compliance">Open launch checklist</Link>
                  </Button>
                )
              ) : (
                <Button onClick={() => void run("launch")}>
                  <Rocket aria-hidden /> Launch and upload {fmtNumber(eligibleCount)}
                </Button>
              )}
            </>
          )}
          {running && (
            <Button disabled aria-busy>
              <LoaderCircle aria-hidden className="animate-spin" /> Working…
            </Button>
          )}
          {phase === "error" && (
            <>
              <Button variant="ghost" onClick={() => onOpenChange(false)}>
                Close
              </Button>
              <Button onClick={() => void run(progress ? "resume" : "launch")}>Try again</Button>
            </>
          )}
          {phase === "done" && <Button onClick={() => onOpenChange(false)}>Done</Button>}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
