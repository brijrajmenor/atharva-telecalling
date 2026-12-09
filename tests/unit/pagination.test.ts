import { describe, expect, it } from "vitest";
import { pageItems } from "@/lib/pagination";

describe("pageItems", () => {
  it("lists every page when there are seven or fewer", () => {
    expect(pageItems(0, 1)).toEqual([0]);
    expect(pageItems(3, 7)).toEqual([0, 1, 2, 3, 4, 5, 6]);
  });

  it("keeps first and last pages and the current page's neighbours, with gaps", () => {
    expect(pageItems(0, 20)).toEqual([0, 1, 2, 3, "gap", 19]);
    expect(pageItems(9, 20)).toEqual([0, "gap", 8, 9, 10, "gap", 19]);
    expect(pageItems(19, 20)).toEqual([0, "gap", 16, 17, 18, 19]);
  });

  it("never shows a gap that hides only one page", () => {
    expect(pageItems(3, 9)).toEqual([0, 1, 2, 3, 4, "gap", 8]);
  });
});
