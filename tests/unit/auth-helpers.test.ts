import { describe, expect, it } from "vitest";
import { safeNextPath } from "@/lib/utils";
import { setPasswordSchema, signInSchema } from "@/lib/validation/auth";
import { portalHome } from "@/lib/auth/roles";
const portalHomeFor = (roles: Parameters<typeof portalHome>[0]["roles"]) => portalHome({ roles });

describe("safeNextPath", () => {
  it("keeps same-site relative paths", () => {
    expect(safeNextPath("/hr?tab=1")).toBe("/hr?tab=1");
  });
  it.each(["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "", null, undefined])(
    "rejects %s",
    (value) => {
      expect(safeNextPath(value as string)).toBe("/");
    },
  );
});

describe("auth validation", () => {
  it("normalises email on sign-in", () => {
    expect(signInSchema.parse({ email: "  Owner@Example.COM ", password: "x" }).email).toBe("owner@example.com");
  });
  it("enforces password rules and confirmation", () => {
    expect(setPasswordSchema.safeParse({ password: "short1", confirm: "short1" }).success).toBe(false);
    expect(setPasswordSchema.safeParse({ password: "onlyletterslong", confirm: "onlyletterslong" }).success).toBe(false);
    expect(setPasswordSchema.safeParse({ password: "goodpassword1", confirm: "different1" }).success).toBe(false);
    expect(setPasswordSchema.safeParse({ password: "goodpassword1", confirm: "goodpassword1" }).success).toBe(true);
  });
});

describe("portal routing", () => {
  it("sends people to their highest role's portal", () => {
    expect(portalHomeFor(["employee", "super_admin"])).toBe("/super-admin");
    expect(portalHomeFor(["employee", "hr"])).toBe("/hr");
    expect(portalHomeFor(["employee"])).toBe("/employee");
    expect(portalHomeFor([])).toBe("/no-access");
  });
});
