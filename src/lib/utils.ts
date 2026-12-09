import { createCn } from "cn/config";

/**
 * Class-name merger that knows the Netcreators Voice type scale. Without this, `text-display` and
 * `text-figure` look like text colours to the merger, so a later `text-primary` silently
 * removes the font size. Every component (including src/components/ui) imports from here.
 */
export const cn = createCn({
  extend: { classGroups: { "font-size": [{ text: ["display", "figure"] }] } },
});
