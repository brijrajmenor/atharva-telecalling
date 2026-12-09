import { describe, expect, it } from "vitest";
import { activeHref, navItemFor, visibleNav } from "@/components/app/nav";
import type { Role } from "@/lib/domain/types";

const RANK: Record<Role, number> = { staff: 1, manager: 2, admin: 3 };
const canAs = (role: Role) => (minimum: Role) => RANK[role] >= RANK[minimum];
const hrefs = (role: Role) => visibleNav(canAs(role)).flatMap((g) => g.items.map((i) => i.href));
const labels = (role: Role) => visibleNav(canAs(role)).map((g) => g.label);

describe("visibleNav", () => {
  it("shows the Setup section to admins", () => {
    expect(labels("admin")).toContain("Setup");
    expect(hrefs("admin")).toEqual(expect.arrayContaining(["/agents", "/settings"]));
  });

  it.each<Role>(["manager", "staff"])("hides the Setup section from %s", (role) => {
    expect(labels(role)).not.toContain("Setup");
    expect(hrefs(role)).not.toContain("/agents");
    expect(hrefs(role)).not.toContain("/settings");
    expect(hrefs(role)).toEqual(expect.arrayContaining(["/dashboard", "/campaigns", "/calls", "/contacts", "/leads", "/follow-ups"]));
  });

  it("hides everything role-gated when the role is unknown", () => {
    expect(visibleNav(() => false).flatMap((g) => g.items.map((i) => i.href))).not.toContain("/settings");
  });
});

describe("breadcrumb lookups", () => {
  it("still name admin pages reached by URL", () => {
    expect(activeHref("/settings/compliance")).toBe("/settings");
    expect(navItemFor("/agents/abc")?.label).toBe("AI agent");
  });

  it("prefer the longest matching prefix", () => {
    expect(activeHref("/calls/live")).toBe("/calls/live");
    expect(activeHref("/calls/xyz")).toBe("/calls");
  });
});
