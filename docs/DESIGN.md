# Design system: Netcreators Voice

## Direction

The users are a hotel's reservations team. They spend a shift going through call results,
deciding whom to call back and keeping guest details straight. The interface should feel like a
well-run front desk: calm, exact and warm. It should not look like a generic SaaS dashboard.

- **Warm linen surfaces** instead of cold greys; **evergreen** as the single primary colour;
  **brass** as a sparing accent, used only for "needs a human" states and highlights.
- **Editorial headings** (Newsreader serif) over a **clear grotesque** for interface text
  (Hanken Grotesk). This gives hospitality character without hurting legibility.
- **Density where work happens.** Tables, lead detail and call review are compact; the dashboard
  breathes a little more.
- **Status is never colour alone.** Every status shows an icon and a label.

## Tokens

All tokens are CSS variables in [`src/app/globals.css`](../src/app/globals.css), exposed to
Tailwind through `@theme inline`. Components use only these: no raw hex values or one-off radii
in components.

### Colour

| Token | Role |
| --- | --- |
| `background` / `foreground` | Page surface and body text |
| `card`, `popover` | Raised surfaces: panels, dialogs, menus |
| `muted` / `muted-foreground` | Quiet fills; secondary text and metadata |
| `primary` / `primary-foreground` | Evergreen: main actions, links, the selected nav item |
| `accent` / `accent-foreground` | Hover and selected-row tint |
| `brass` / `brass-foreground` | Accent fills (sparingly) |
| `success`, `warning`, `info`, `destructive` | Status **fills**, always used as a tint (8–16 %) |
| `success-ink`, `warning-ink`, `info-ink`, `destructive-ink`, `brass-ink` | Status **text and icons**, tuned to read on their own tint |
| `border` | Dividers and panel edges (decorative) |
| `input` | Control fills in dark mode |
| `control` | Boundaries of form controls: input, select, textarea, checkbox, radio, switch track |
| `ring` | Focus outline |
| `chart-1…3`, `chart-muted` | Recharts series, in fixed order, plus the grid and empty colour |

Dark mode has its own values for every token: deep evergreen-black surfaces, lighter inks and
translucent borders. It is not an automatic inversion.

### Contrast, measured

Ratios are computed from the token values with the WCAG 2.x formula. Status inks are measured on
their own tinted badge background over a card.

| Pair | Light | Dark | Needs |
| --- | --- | --- | --- |
| foreground / background | 16.4 | 15.9 | 4.5 |
| muted-foreground / card | 6.2 | 7.0 | 4.5 |
| muted-foreground / muted | 5.4 | 6.2 | 4.5 |
| primary-foreground / primary (buttons) | 7.8 | 9.6 | 4.5 |
| primary / card (links) | 8.1 | 9.6 | 4.5 |
| success-ink on its badge | 6.5 | 7.6 | 4.5 |
| warning-ink on its badge | 5.9 | 7.7 | 4.5 |
| destructive-ink on its badge | 5.8 | 6.9 | 4.5 |
| info-ink on its badge | 6.6 | 7.8 | 4.5 |
| brass-ink on its badge | 5.9 | 7.1 | 4.5 |
| ring / card (focus indicator) | 4.6 | 4.7 | 3.0 |
| control / card and background (control boundary) | ≥ 3.0 | ≥ 3.1 | 3.0 |

### Typography

| Use | Font | Token or class |
| --- | --- | --- |
| Interface text | Hanken Grotesk (`--font-ui`), with stylistic sets `ss01`, `cv11` | `font-sans`, the default |
| Page titles, panel titles, KPI figures | Newsreader (`--font-display`) | `font-heading` |
| Phone numbers, IDs, generated prompts | Geist Mono (`--font-code`) | `font-mono` |

- **Scale:** `text-display` (1.75 rem, page `h1`), `text-figure` (2 rem, KPI numbers), then
  Tailwind's `text-base`, `text-sm` and `text-xs`.
- **Numbers** in tables and KPIs use the `.tabular` utility (tabular, lining figures) so columns
  line up.
- All three fonts are self-hosted through `next/font`, with `display: swap`.

### Space, shape, depth

- **Spacing:** Tailwind's 4 px scale. Page gutters are 16 px on mobile and 20–32 px on larger
  screens; panels have 16–20 px of padding.
- **Radii:** `--radius` is 0.5 rem, with `sm` … `4xl` derived from it. Most things use `md` or
  `lg`. Pills appear only where shape carries meaning, such as the switch track.
- **Depth:** surfaces are separated by tone and a 1 px border, not by shadows. Shadows are kept
  for floating layers (menus, popovers, dialogs) and a hairline lift on the selected nav item and
  segmented-control option.

### Motion

- `--ease-out-soft` (`cubic-bezier(0.22, 1, 0.36, 1)`), `--duration-fast` (150 ms) and
  `--duration-base` (220 ms).
- Motion shows a change of state: dialogs and sheets, sidebar collapse, the progress bar, row
  hover. There are no decorative loops.
- `prefers-reduced-motion: reduce` cuts every animation and transition to near zero in
  `globals.css`; components also use `motion-reduce:` variants.

## Components

The foundation is shadcn/ui (Radix, *radix-nova* style), restyled with the tokens above, in
`src/components/ui`. Product components live in `src/components/app`. Several were adapted from
21st.dev and restyled with Netcreators Voice tokens:

| Component | Origin | Changes made here |
| --- | --- | --- |
| `AppShell` | 21st.dev *Dashboard Shell*, used as a layout reference | Collapsible rail on desktop and a sheet drawer on mobile; built from the project's own primitives. |
| `Transcript` (`ui/transcript.tsx`) | chatcn *Transcript*, via 21st.dev | Timestamps and seeking turned off (Sarvam provides no per-line times); `--chatcn-*` variables mapped to Netcreators Voice tokens. |
| `FileDropzone` | 21st.dev *File Dropzone* | Single CSV file; keyboard and screen-reader labels; token colours. |
| `Stepper` | 21st.dev *Wizard Steps* | Used by the import wizard; `aria-current="step"`. |
| `TableToolbar` | 21st.dev *Data Table Toolbar* / *Filter Toolbar* | Search, facet filter menus that show their active count, and a selection bar for bulk actions. |
| Sign-in page (`app/login`) | 21st.dev *Split Sign In Form* (code) | Form column with a haloed icon badge, and an inset panel tinted with `primary` (capped at 10% so muted text keeps 4.5:1). "Forgot password?" sits beside the Password label. "Keep me signed in" sets Firebase persistence: kept sessions survive closing the browser, otherwise the session lasts only for that tab. Social sign-in, the testimonial and the hardcoded-colour button were left out. |
| `KpiStrip` tiles | 21st.dev *KPI Tile* (preview only; code not downloaded yet) | Figure, a change chip against the previous period, and a trend line, inside the existing ruled ledger. |
| `Sparkline`, `SparklineCell` (`charts/sparkline.tsx`) | 21st.dev *Spark Table* (preview only) | Recharts line; the dashboard's Campaign activity panel is a spark table built from `DataTable`. |
| `DataTable` footer | 21st.dev *Data Table* (preview only) | "Showing X–Y of Z" and numbered pages (`lib/pagination.ts`), with `aria-current="page"`. |

Other key product components:

- **`Panel`:** a titled surface with description and actions, and a `flush` variant for tables.
- **`DataTable`:** sortable columns, `hideBelow` to drop columns on small screens, numbered
  pagination, loading skeletons, an empty state, and a caption for screen readers.
- **`StatusBadge`:** icon plus label, tinted by tone; `TONE_CLASSES` maps tones to tokens.
- **`KpiStrip`:** a row of figures with captions. It is one strip rather than a set of identical
  stat cards. Optional per tile:
  - **Change chip.** Arrow, sign and value (`+5`, `−3 pts`, `+14s`). Colour shows whether the
    change is good news, never direction alone: success for good, destructive for bad, muted
    when "up" is neither (call volume, talk time). The comparison period is named once under the
    strip, and read to screen readers with each chip.
  - **Trend line.** Shown along the bottom; hover or tap prints a point's value in the caption
    line.
  - The dashboard compares only when the hotel existed for the whole previous period.
- **Figures** use proportional numerals, since tabular spacing looks loose at display size;
  columns of numbers stay tabular.
- **`Notice`:** inline callouts with a tone and an icon. Danger notices use `role="alert"`.
- **`ConfirmDialog`:** every destructive or irreversible action goes through it.
- **`EmptyState`:** says what will appear and how to make it appear.
- **`DemoBadge`:** shown on every record created by the seed script.

### Charts

Charts use Recharts with `chart-1…3` in fixed order; series are never coloured by rank. The
palette was checked for colour-vision deficiency separation on both card surfaces.

- The calls-per-day bars have 4 px rounded data ends anchored to the baseline.
- The grid and axes are recessive.
- A hover tooltip gives the exact values.
- Proportions such as outcomes and the lead pipeline are bar lists with their numbers written
  out (`charts/bar-list.tsx`), so no figure depends on reading a chart. The KPI strip repeats
  the headline totals.
- **Sparklines:**
  - The line is `muted-foreground` at 75%. The latest point is `primary`, with a 1.5 px ring
    in `card` so it stays distinct where it sits on the line.
  - The y-axis starts at zero.
  - Up to 31 days plot daily; longer ranges plot 7-day sums ending today.
  - There is no floating tooltip, which rounded containers would clip. The parent prints the
    hovered point: the caption line in a tile, or a readout beside the line in a table.
  - The line is hidden from assistive tech; a one-sentence summary (first, latest and highest
    values) is read instead.

## Responsive behaviour

| Width | Layout |
| --- | --- |
| < 640 px (`sm`) | Single column. Navigation in a drawer from the top bar. Tables keep their key columns (`hideBelow`). Dialogs span the width, less a 1 rem margin. |
| 640–1023 px | Two-column forms and grids where they fit; the drawer is still used for navigation. |
| ≥ 1024 px (`lg`) | Persistent sidebar (15.5 rem), collapsible to a 4 rem icon rail with tooltips. |
| ≥ 1280 px (`xl`) | Side-by-side panels: lead detail, settings and the dashboard. |

Page-layout grids always declare `grid-cols-1` as their base. Without it, a single-column grid's
track is `auto`: it grows to fit a table's minimum width, or the full width of truncated text,
and the phone layout zooms out instead of the table scrolling.

## Accessibility checklist (WCAG 2.2 AA)

- Semantic landmarks (`header`, `nav`, `main`). One `h1` per page. Panels use headings in order.
- Every control has an accessible name, and icon-only buttons have `aria-label`. Form fields are
  wired to their label, description and error with `fieldAria()`, using `aria-describedby` and
  `aria-invalid`.
- The focus outline is always visible (`ring`, at least 3:1). Dialogs and menus trap and restore
  focus (Radix).
- Text contrast is at least 4.5:1, and control boundaries at least 3:1 (table above).
- Status is never shown by colour alone. Toasts are announced (Sonner), and the launch
  progress is a polite live region.
- Touch targets are at least 24 × 24 px. Switches and checkboxes extend their hit area with a
  pseudo-element.
- Reduced motion is respected everywhere.
