import { describe, expect, it } from "vitest";
import { settledValue } from "@/lib/server/settled";

describe("settledValue", () => {
  it("returns fulfilled values", async () => {
    const [result] = await Promise.allSettled([Promise.resolve(7)]);
    expect(settledValue(result)).toBe(7);
  });

  it("rethrows in the order the caller asks, not the order reads fail", async () => {
    const late = new Error("late");
    const early = new Error("early");
    const [first, second] = await Promise.allSettled([
      new Promise((_, reject) => setTimeout(() => reject(late), 5)),
      Promise.reject(early),
    ]);
    expect(() => settledValue(first)).toThrow(late);
    expect(() => settledValue(second)).toThrow(early);
  });
});
