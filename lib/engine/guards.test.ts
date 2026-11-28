import { describe, expect, it } from "vitest";
import { approveMoveInError, confirmMoveOutError, entryWriteError, parseRole, submitMoveOutError } from "./guards";

const base = { mode: "shared" as const, moveInLockedAt: "2026-01-01T10:00:00Z", moveOutLockedAt: null, tenantConfirmedAt: null, tenantMoveOutSubmittedAt: null };

describe("role guards", () => {
  it("accepts only known roles", () => {
    expect(parseRole("tenant")).toBe("tenant");
    expect(parseRole("landlord")).toBe("landlord");
    expect(parseRole("admin")).toBeNull();
    expect(parseRole(null)).toBeNull();
  });

  it("lets only the tenant approve a locked shared Move-In report once", () => {
    expect(approveMoveInError(base, "tenant")).toBeNull();
    expect(approveMoveInError(base, "landlord")).toMatch(/Only the tenant/);
    expect(approveMoveInError(base, null)).toMatch(/Only the tenant/);
    expect(approveMoveInError({ ...base, moveInLockedAt: null }, "tenant")).toMatch(/not finished/);
    expect(approveMoveInError({ ...base, tenantConfirmedAt: "x" }, "tenant")).toMatch(/already/);
    expect(approveMoveInError({ ...base, mode: "independent" }, "tenant")).toMatch(/shared/);
  });

  it("closes tenant Move-In evidence after approval", () => {
    expect(entryWriteError(base, "move_in", "tenant")).toBeNull();
    expect(entryWriteError({ ...base, tenantConfirmedAt: "x" }, "move_in", "tenant")).toMatch(/approved/);
    expect(entryWriteError({ ...base, tenantConfirmedAt: "x" }, "move_in", "landlord")).toBeNull();
  });

  it("orders Move-Out: tenant first, then landlord, then final", () => {
    expect(entryWriteError(base, "move_out", "landlord")).toMatch(/Waiting for the tenant/);
    expect(entryWriteError(base, "move_out", "tenant")).toBeNull();
    const submitted = { ...base, tenantMoveOutSubmittedAt: "x" };
    expect(entryWriteError(submitted, "move_out", "landlord")).toBeNull();
    expect(entryWriteError(submitted, "move_out", "tenant")).toMatch(/already submitted/);
    expect(entryWriteError({ ...submitted, moveOutLockedAt: "y" }, "move_out", "landlord")).toMatch(/final/);
  });

  it("does not apply shared ordering to independent tenants", () => {
    const own = { ...base, mode: "independent" as const };
    expect(entryWriteError(own, "move_out", "tenant")).toBeNull();
    expect(entryWriteError({ ...own, moveOutLockedAt: "y" }, "move_out", "tenant")).toMatch(/final/);
  });

  it("lets only the tenant submit and only the landlord confirm Move-Out", () => {
    expect(submitMoveOutError(base, "tenant")).toBeNull();
    expect(submitMoveOutError(base, "landlord")).toMatch(/Only the tenant/);
    const submitted = { ...base, tenantMoveOutSubmittedAt: "x" };
    expect(confirmMoveOutError(base, "landlord")).toMatch(/not submitted/);
    expect(confirmMoveOutError(submitted, "tenant")).toMatch(/Only the landlord/);
    expect(confirmMoveOutError(submitted, "landlord")).toBeNull();
    expect(confirmMoveOutError({ ...submitted, moveOutLockedAt: "y" }, "landlord")).toMatch(/already final/);
  });
});
