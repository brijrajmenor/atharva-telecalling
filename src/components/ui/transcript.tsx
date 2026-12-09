"use client"

// Adapted from chatcn's Transcript (https://chatcn.dev), found on 21st.dev.
// Changes for this app:
//  - The live "follow" mode (stick-to-bottom scrolling, conversation announcer) is removed:
//    Sarvam delivers transcripts after a call ends, so transcripts here are always static.
//  - The chatcn theme is no longer injected at runtime. Its --chatcn-* variables are mapped to
//    the Netcreators Voice design tokens in globals.css, so the component follows light and dark themes.
//  - Call pages pass showTimestamps={false} and no onSeek: Sarvam has no per-line timings.

import * as React from "react"
import { forwardRef, createElement, type SVGAttributes, type ForwardRefExoticComponent, type RefAttributes } from "react"
import { cn } from "@/lib/utils"

/* -------------------------------------------------------------------------------------------------
 * Types
 * -----------------------------------------------------------------------------------------------*/

export type TranscriptRole = "user" | "assistant" | "system"

export interface TranscriptSegment {
  id: string
  role: TranscriptRole
  /** Speaker label override, for example "Noor". */
  speaker?: string
  /** Settled text. */
  text: string
  /** Words the recognizer has not settled yet, appended in a lighter gray. */
  interim?: string
  /** Milliseconds from the start of the session. Shown as m:ss. */
  at?: number
  /** `voice` (spoken, the default) or `text` (typed while in text mode). */
  channel?: "voice" | "text"
  /** Barge-in: the assistant was cut off. `text` is what was spoken before the cut. */
  interrupted?: boolean
  /** The rest of the reply that was never spoken, shown struck after the cut. */
  unspoken?: string
  /** Still being spoken or streamed. Shows the streaming caret. */
  live?: boolean
}

export interface TranscriptProps extends Omit<React.ComponentProps<"div">, "children"> {
  segments: TranscriptSegment[]
  /** Label for user segments. Default "You". */
  userLabel?: string
  /** Label for assistant segments. Default "Assistant". */
  assistantLabel?: string
  /** Makes timestamps buttons that seek playback to that moment, in ms. */
  onSeek?: (ms: number) => void
  /** The segment being played back. Highlighted and kept in view. */
  activeId?: string
  /** Default true. */
  showTimestamps?: boolean
  /**
   * `stacked`: speaker and time above the text, for live conversation. `inline`: a time and
   * speaker gutter at the start of every line, dense, for meeting capture and playback.
   */
  layout?: "stacked" | "inline"
  /** Shown while there are no segments. */
  empty?: React.ReactNode
  /** Accessible name of the transcript. Default "Transcript". */
  label?: string
  /** Read finished assistant segments to screen readers, once, never word by word. Default true. */
  announce?: boolean
}

interface Group {
  key: string
  role: TranscriptRole
  speaker: string
  segments: TranscriptSegment[]
}

function groupSegments(
  segments: TranscriptSegment[],
  labels: { user: string; assistant: string },
): Group[] {
  const groups: Group[] = []
  for (const segment of segments) {
    const speaker =
      segment.speaker ??
      (segment.role === "user" ? labels.user : segment.role === "assistant" ? labels.assistant : "")
    const last = groups[groups.length - 1]
    if (
      last &&
      segment.role !== "system" &&
      last.role === segment.role &&
      last.speaker === speaker
    ) {
      last.segments.push(segment)
    } else {
      groups.push({ key: segment.id, role: segment.role, speaker, segments: [segment] })
    }
  }
  return groups
}

/* -------------------------------------------------------------------------------------------------
 * Body
 * -----------------------------------------------------------------------------------------------*/

interface BodyProps {
  segments: TranscriptSegment[]
  groups: Group[]
  layout: "stacked" | "inline"
  showTimestamps: boolean
  onSeek?: (ms: number) => void
  activeId?: string
  empty?: React.ReactNode
  announce: boolean
  announceFn?: (text: string) => void
}

/** Announces finished assistant segments through the conversation's live region. */
function useAnnounce(
  segments: TranscriptSegment[],
  enabled: boolean,
  announce?: (t: string) => void,
) {
  const seen = React.useRef<Set<string> | null>(null)
  React.useEffect(() => {
    // History present on mount is not read out.
    if (seen.current === null) {
      seen.current = new Set(segments.filter((s) => !s.live && !s.interim).map((s) => s.id))
      return
    }
    if (!enabled || !announce) return
    for (const s of segments) {
      if (s.role !== "assistant" || s.live || s.interim || seen.current.has(s.id)) continue
      seen.current.add(s.id)
      const text = s.text.trim()
      if (text) announce(s.interrupted ? `${text} (interrupted)` : text)
    }
  }, [segments, enabled, announce])
}

interface IconProps extends SVGAttributes<SVGSVGElement> {
  /** Width and height. Number means px. Default 24. */
  size?: number | string
  /** Stroke width in viewBox units (24 grid). Default 1.5. */
  strokeWidth?: number | string
  /** Keep the rendered stroke at `strokeWidth` px at any size. */
  absoluteStrokeWidth?: boolean
  /** Stroke color. Default currentColor. */
  color?: string
  /** Accessible name. Renders <title> and sets role="img"; without it the icon is aria-hidden. */
  title?: string
}

export type Icon = ForwardRefExoticComponent<IconProps & RefAttributes<SVGSVGElement>>

/** Shape elements an icon may contain. */
type IconElement = "path" | "circle" | "rect" | "ellipse" | "line" | "polyline" | "polygon"

/** An icon's drawing: a flat list of [element, attributes] pairs, lucide compatible. */
export type IconNode = ReadonlyArray<readonly [IconElement, Readonly<Record<string, string>>]>

const toPascal = (name: string): string =>
  name
    .split("-")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join("")

/**
 * Builds a React icon component from an icon node.
 * `name` is the kebab-case icon name, used for the class `chatcn-icon-<name>` and displayName.
 */
export function createIcon(name: string, iconNode: IconNode): Icon {
  // biome-ignore lint/correctness/noComponentHookFactories: runs once per icon at module load
  const Component = forwardRef<SVGSVGElement, IconProps>(function ChatcnIcon(
    {
      size = 24,
      strokeWidth = 1.5,
      absoluteStrokeWidth = false,
      color = "currentColor",
      title,
      className,
      children,
      ...rest
    },
    ref,
  ) {
    const stroke = absoluteStrokeWidth
      ? (Number(strokeWidth) * 24) / Number.parseFloat(String(size))
      : strokeWidth
    const labelled = Boolean(title || rest["aria-label"] || rest["aria-labelledby"])
    return createElement(
      "svg",
      {
        ref,
        xmlns: "http://www.w3.org/2000/svg",
        width: size,
        height: size,
        viewBox: "0 0 24 24",
        fill: "none",
        stroke: color,
        strokeWidth: stroke,
        strokeLinecap: "round",
        strokeLinejoin: "round",
        "data-slot": "icon",
        className: className
          ? `chatcn-icon chatcn-icon-${name} ${className}`
          : `chatcn-icon chatcn-icon-${name}`,
        ...(labelled ? { role: "img" } : { "aria-hidden": true }),
        ...rest,
      },
      title ? createElement("title", null, title) : null,
      ...iconNode.map(([tag, attrs], i) => createElement(tag, { key: i, ...attrs })),
      children,
    )
  })
  Component.displayName = `${toPascal(name)}Icon`
  return Component
}

const iconNode: IconNode = [
  ["path", {"d":"M2.75 10.5v3"}],
  ["path", {"d":"M6.45 7v10"}],
  ["path", {"d":"M10.15 3.5v17"}],
  ["path", {"d":"M13.85 8.5v7"}],
  ["path", {"d":"M17.55 5.5v13"}],
  ["path", {"d":"M21.25 10.5v3"}],
]

const AudioLinesIcon: Icon = /* @__PURE__ */ createIcon("audio-lines", iconNode)

/* -------------------------------------------------------------------------------------------------
 * Helpers
 * -----------------------------------------------------------------------------------------------*/

function formatTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const h = Math.floor(total / 3600)
  const m = Math.floor((total % 3600) / 60)
  const s = String(total % 60).padStart(2, "0")
  return h > 0 ? `${h}:${String(m).padStart(2, "0")}:${s}` : `${m}:${s}`
}

function spokenTime(ms: number) {
  const total = Math.max(0, Math.floor(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  const parts: string[] = []
  if (m) parts.push(`${m} ${m === 1 ? "minute" : "minutes"}`)
  parts.push(`${s} ${s === 1 ? "second" : "seconds"}`)
  return parts.join(" ")
}

/* -------------------------------------------------------------------------------------------------
 * Parts
 * -----------------------------------------------------------------------------------------------*/

function Timestamp({
  ms,
  speaker,
  onSeek,
  className,
}: {
  ms: number
  speaker: string
  onSeek?: (ms: number) => void
  className?: string
}) {
  const text = formatTime(ms)
  if (!onSeek) {
    return (
      <time
        dateTime={`PT${Math.floor(ms / 1000)}S`}
        className={cn("text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) tabular-nums", className)}
      >
        {text}
      </time>
    )
  }
  return (
    <button
      type="button"
      onClick={() => onSeek(ms)}
      // Starts with the time it shows, so voice control can say "0:02".
      aria-label={`${text}, play from ${spokenTime(ms)}${speaker ? `, ${speaker}` : ""}`}
      data-slot="transcript-seek"
      className={cn(
        "chatcn-focus text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) rounded-(--chatcn-radius-xs) -mx-1 px-1 tabular-nums",
        "hover:bg-(color:--chatcn-fill-hover) hover:text-(color:--chatcn-fg) transition-colors duration-150",
        "relative pointer-coarse:after:absolute pointer-coarse:after:-inset-2 pointer-coarse:after:content-['']",
        className,
      )}
    >
      {text}
    </button>
  )
}

const iconNode2: IconNode = [
  ["path", {"d":"M5.5 5h13a3 3 0 0 1 3 3v8a3 3 0 0 1-3 3h-13a3 3 0 0 1-3-3V8a3 3 0 0 1 3-3"}],
  ["path", {"d":"M6.5 9.25h.01"}],
  ["path", {"d":"M6.5 12.25h.01"}],
  ["path", {"d":"M10.17 9.25h.01"}],
  ["path", {"d":"M10.17 12.25h.01"}],
  ["path", {"d":"M13.83 9.25h.01"}],
  ["path", {"d":"M13.83 12.25h.01"}],
  ["path", {"d":"M17.5 9.25h.01"}],
  ["path", {"d":"M17.5 12.25h.01"}],
  ["path", {"d":"M8 15.5h8"}],
]

const KeyboardIcon: Icon = /* @__PURE__ */ createIcon("keyboard", iconNode2)

type StreamingCaretStatus = "streaming" | "waiting" | "done"

interface StreamingCaretProps extends Omit<React.ComponentProps<"span">, "children"> {
  /**
   * `streaming` is solid, `waiting` blinks slowly, `done` removes the caret. Defaults to
   * `streaming`.
   */
  status?: StreamingCaretStatus
  /**
   * Pass the streamed text (or anything that changes with each token). While it keeps changing
   * the caret stays solid; once it holds still for `idleMs` the caret starts to blink.
   */
  activity?: unknown
  /** Quiet time before the caret switches to blinking. Defaults to 600 ms. */
  idleMs?: number
}

/**
 * The signature mark: a small rounded square that means "the model is writing here". It sits on
 * the text baseline at 0.55em, so it scales with whatever text it follows. Solid while tokens flow,
 * a slow 1.2 s blink only while waiting, gone when done. Static under reduced motion.
 */
function StreamingCaret({
  status = "streaming",
  activity,
  idleMs = 600,
  className,
  ...props
}: StreamingCaretProps) {
  // Remembers which `activity` value went quiet; any new activity makes it stale, so no reset is needed.
  const [idleAt, setIdleAt] = React.useState<{ activity: unknown } | null>(null)
  const tracking = activity !== undefined && status === "streaming"

  React.useEffect(() => {
    if (!tracking) return
    const id = window.setTimeout(() => setIdleAt({ activity }), idleMs)
    return () => window.clearTimeout(id)
  }, [activity, tracking, idleMs])
  const idle = idleAt !== null && Object.is(idleAt.activity, activity)

  if (status === "done") return null
  const blinking = status === "waiting" || (tracking && idle)

  return (
    <span
      aria-hidden="true"
      data-slot="streaming-caret"
      data-caret-state={blinking ? "waiting" : "streaming"}
      className={cn(
        "bg-(color:--chatcn-accent) ms-0.5 inline-block size-[0.55em] translate-y-[0.04em] rounded-[0.12em] align-baseline forced-colors:bg-[CanvasText]",
        blinking &&
          "animate-[chatcn-caret-blink_1.2s_steps(1,end)_infinite] motion-reduce:animate-none",
        className,
      )}
      {...props}
    />
  )
}

/** The text of one segment: settled words, interim words, the cut and the unspoken rest. */
function SegmentText({ segment }: { segment: TranscriptSegment }) {
  const typed = segment.channel === "text"
  return (
    <>
      {typed ? (
        <span className="me-1.5 inline-flex translate-y-[0.12em] align-baseline">
          <KeyboardIcon aria-hidden="true" className="text-(color:--chatcn-fg-subtle) size-[1em]" />
          <span className="sr-only">Typed: </span>
        </span>
      ) : null}
      {segment.text}
      {segment.interim ? (
        <span data-slot="transcript-interim" className="text-(color:--chatcn-fg-subtle)">
          {segment.text && !/\s$/.test(segment.text) ? " " : ""}
          {segment.interim}
        </span>
      ) : null}
      {segment.interrupted ? (
        <>
          {/* The cut: a hairline at the exact point the user spoke over the reply. */}
          <span
            aria-hidden="true"
            data-slot="transcript-cut"
            className="bg-(color:--chatcn-accent) mx-1 inline-block h-[1.05em] w-px translate-y-[0.18em] align-baseline"
          />
          {segment.unspoken ? (
            <span
              data-slot="transcript-unspoken"
              className="text-(color:--chatcn-fg-subtle) decoration-(color:--chatcn-border-strong) line-through"
            >
              <span className="sr-only">Not spoken: </span>
              {segment.unspoken}
            </span>
          ) : null}
          <span className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) ms-2 font-medium whitespace-nowrap">
            Interrupted
          </span>
        </>
      ) : null}
      {segment.live ? (
        <StreamingCaret activity={`${segment.text}${segment.interim ?? ""}`} />
      ) : null}
    </>
  )
}

function TranscriptBody({
  segments,
  groups,
  layout,
  showTimestamps,
  onSeek,
  activeId,
  empty,
  announce,
  announceFn,
}: BodyProps) {
  useAnnounce(segments, announce, announceFn)

  if (segments.length === 0) {
    return (
      <div
        data-slot="transcript-empty"
        className="flex min-h-40 flex-1 flex-col items-center justify-center gap-2 px-6 text-center"
      >
        {empty ?? (
          <>
            <AudioLinesIcon aria-hidden="true" className="text-(color:--chatcn-fg-subtle) size-5" />
            <p className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-subtle) max-w-60 text-pretty">
              What you and the assistant say appears here as you talk.
            </p>
          </>
        )}
      </div>
    )
  }

  if (layout === "inline") {
    return (
      <div data-slot="transcript-lines" className="flex flex-col">
        {groups.flatMap((group) =>
          group.segments.map((segment, i) => {
            const active = segment.id === activeId
            if (group.role === "system") {
              return (
                <p
                  key={segment.id}
                  data-slot="transcript-system"
                  className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) py-2 text-center"
                >
                  {segment.text}
                </p>
              )
            }
            return (
              <div
                key={segment.id}
                data-slot="transcript-segment"
                data-role={segment.role}
                data-active={active ? "" : undefined}
                aria-current={active ? "true" : undefined}
                className={cn(
                  "rounded-(--chatcn-radius-md) -mx-2 grid grid-cols-[auto_1fr] items-baseline gap-x-3 px-2 py-1 sm:grid-cols-[auto_5.5rem_1fr]",
                  "transition-colors duration-150",
                  active && "bg-(color:--chatcn-fill)",
                  i === 0 && "not-first:mt-2",
                )}
              >
                <span className="w-10">
                  {showTimestamps && segment.at !== undefined ? (
                    <Timestamp ms={segment.at} speaker={group.speaker} onSeek={onSeek} />
                  ) : null}
                </span>
                <span
                  title={group.speaker}
                  className={cn(
                    "text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg) truncate leading-[22px] font-medium max-sm:col-start-2",
                    i > 0 && "max-sm:hidden sm:invisible",
                  )}
                >
                  {group.speaker}
                </span>
                <p
                  className={cn(
                    "text-[0.875rem]/[1.25rem] tracking-[-0.003em] min-w-0 leading-[22px] text-pretty [overflow-wrap:anywhere] max-sm:col-start-2",
                    active || segment.role === "user" ? "text-(color:--chatcn-fg)" : "text-(color:--chatcn-fg-muted)",
                  )}
                >
                  <SegmentText segment={segment} />
                </p>
              </div>
            )
          }),
        )}
      </div>
    )
  }

  return (
    <>
      {groups.map((group) => {
        if (group.role === "system") {
          const segment = group.segments[0] as TranscriptSegment
          return (
            <div
              key={group.key}
              data-slot="transcript-system"
              className="text-[0.75rem]/[1rem] text-(color:--chatcn-fg-subtle) flex items-center gap-3 text-center"
            >
              <span aria-hidden="true" className="bg-(color:--chatcn-border) h-px flex-1" />
              <span>
                {segment.text}
                {showTimestamps && segment.at !== undefined ? (
                  <span className="tabular-nums"> · {formatTime(segment.at)}</span>
                ) : null}
              </span>
              <span aria-hidden="true" className="bg-(color:--chatcn-border) h-px flex-1" />
            </div>
          )
        }
        const first = group.segments[0] as TranscriptSegment
        return (
          <section
            key={group.key}
            data-slot="transcript-group"
            data-role={group.role}
            aria-label={group.speaker}
            className="flex flex-col gap-1"
          >
            <header className="flex h-5 items-baseline gap-2">
              <span className="text-[0.8125rem]/[1.25rem] text-(color:--chatcn-fg-muted) font-medium">
                {group.speaker}
              </span>
              {showTimestamps && first.at !== undefined ? (
                <Timestamp ms={first.at} speaker={group.speaker} onSeek={onSeek} />
              ) : null}
            </header>
            <div className="flex flex-col gap-2">
              {group.segments.map((segment) => {
                const active = segment.id === activeId
                return (
                  <p
                    key={segment.id}
                    data-slot="transcript-segment"
                    data-role={segment.role}
                    data-active={active ? "" : undefined}
                    aria-current={active ? "true" : undefined}
                    className={cn(
                      "text-[0.9375rem]/[1.5rem] tracking-[-0.006em] text-(color:--chatcn-fg) max-w-[68ch] text-pretty [overflow-wrap:anywhere]",
                      "rounded-(--chatcn-radius-sm) -mx-2 px-2 transition-colors duration-150",
                      active && "bg-(color:--chatcn-fill)",
                    )}
                  >
                    <SegmentText segment={segment} />
                  </p>
                )
              })}
            </div>
          </section>
        )
      })}
    </>
  )
}

/**
 * Call transcript. Groups consecutive lines by speaker in a scrollable log whose edges fade when
 * lines are hidden. Timestamps become seek buttons when `onSeek` is set (unused here: Sarvam
 * transcripts have no per-line times).
 */
export function Transcript({
  segments,
  userLabel = "You",
  assistantLabel = "Assistant",
  onSeek,
  activeId,
  showTimestamps = true,
  layout = "stacked",
  empty,
  label = "Transcript",
  announce = true,
  className,
  ...props
}: TranscriptProps) {
  const groups = React.useMemo(
    () => groupSegments(segments, { user: userLabel, assistant: assistantLabel }),
    [segments, userLabel, assistantLabel],
  )
  const contentClass = cn(
    "max-w-none px-4 sm:px-5",
    layout === "inline" ? "gap-0 py-3" : "gap-5 py-4",
    segments.length === 0 && "min-h-full",
  )

  // Playback: keep the active line in view. Instant under reduced motion.
  const staticRef = React.useRef<HTMLDivElement>(null)
  React.useEffect(() => {
    if (!activeId) return
    const root = staticRef.current
    const el = root?.querySelector<HTMLElement>(`[data-active]`)
    if (!root || !el) return
    const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches
    // Scroll the transcript only. scrollIntoView would also move the page while it plays.
    const box = root.getBoundingClientRect()
    const line = el.getBoundingClientRect()
    const delta =
      line.top < box.top
        ? line.top - box.top
        : line.bottom > box.bottom
          ? line.bottom - box.bottom
          : 0
    if (delta) root.scrollBy({ top: delta, behavior: reduced ? "auto" : "smooth" })
  }, [activeId])

  // Static scrolling: mark which edges hide lines, so they fade instead of cutting a line in half.
  React.useLayoutEffect(() => {
    const el = staticRef.current
    if (!el) return
    const update = () => {
      el.toggleAttribute("data-scroll-top", el.scrollTop > 1)
      el.toggleAttribute("data-scroll-bottom", el.scrollTop + el.clientHeight < el.scrollHeight - 1)
    }
    update()
    el.addEventListener("scroll", update, { passive: true })
    const observer = new ResizeObserver(update)
    observer.observe(el)
    if (el.firstElementChild) observer.observe(el.firstElementChild)
    return () => {
      el.removeEventListener("scroll", update)
      observer.disconnect()
    }
  }, [])

  const body = {
    segments,
    groups,
    layout,
    showTimestamps,
    onSeek,
    activeId,
    empty,
    announce,
  }

  return (
    <div
      data-slot="transcript"
      data-layout={layout}
      className={cn("relative flex min-h-0 flex-1 flex-col overflow-hidden", className)}
      {...props}
    >
      <div
        ref={staticRef}
        role="log"
        aria-label={label}
        aria-live="off"
        // biome-ignore lint/a11y/noNoninteractiveTabindex: scrollable regions must be focusable
        tabIndex={0}
        className={cn(
          "chatcn-scroll min-h-0 flex-1 overflow-y-auto outline-none",
          "focus-visible:outline-(color:--chatcn-accent) focus-visible:outline-2 focus-visible:-outline-offset-2",
          "[--edge-bottom:black] [--edge-top:black] [--fade-bottom:0px] [--fade-top:0px]",
          "data-[scroll-top]:[--edge-top:transparent] data-[scroll-top]:[--fade-top:1.5rem]",
          "data-[scroll-bottom]:[--edge-bottom:transparent] data-[scroll-bottom]:[--fade-bottom:2rem]",
          "[mask-image:linear-gradient(to_bottom,var(--edge-top),black_var(--fade-top),black_calc(100%-var(--fade-bottom)),var(--edge-bottom))]",
          // Keyboard scrolling reads every line at full strength.
          "focus-visible:[mask-image:none]",
        )}
      >
        <div className={cn("flex flex-col", contentClass)}>
          <TranscriptBody {...body} />
        </div>
      </div>
    </div>
  )
}

export default Transcript
