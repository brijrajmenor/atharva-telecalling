import { describe, expect, it } from "vitest";
import { CALL_RATE_INR_PER_MIN, billableMinutes, estimateCostInr } from "@/config/billing";
import { fmtInr } from "@/lib/format";

describe("call billing estimate", () => {
  it("bills Rs 11 a minute", () => {
    expect(CALL_RATE_INR_PER_MIN).toBe(11);
    expect(estimateCostInr(3)).toBe(33);
    expect(estimateCostInr(0)).toBe(0);
  });

  it("rounds each call up to the whole minute", () => {
    expect(billableMinutes(1)).toBe(1);
    expect(billableMinutes(59.4)).toBe(1);
    expect(billableMinutes(60)).toBe(1);
    expect(billableMinutes(61)).toBe(2);
    expect(billableMinutes(600)).toBe(10);
  });

  it("bills nothing for calls without a duration", () => {
    expect(billableMinutes(0)).toBe(0);
    expect(billableMinutes(-5)).toBe(0);
    expect(billableMinutes(undefined)).toBe(0);
    expect(billableMinutes(null)).toBe(0);
    expect(billableMinutes(Number.NaN)).toBe(0);
  });
});

describe("fmtInr", () => {
  it("shows whole rupees without decimals, in Indian grouping", () => {
    expect(fmtInr(0)).toBe("₹0");
    expect(fmtInr(11)).toBe("₹11");
    expect(fmtInr(1234)).toBe("₹1,234");
    expect(fmtInr(123456)).toBe("₹1,23,456");
    expect(fmtInr(undefined)).toBe("₹0");
  });

  it("keeps paise when the amount has them", () => {
    expect(fmtInr(12.5)).toBe("₹12.50");
  });
});
