import { describe, expect, it } from "vitest";
import { isTransientDbError } from "../db-errors.js";

const withCode = (message: string, code: string) => Object.assign(new Error(message), { code });

describe("isTransientDbError", () => {
  it("recognises a dropped or unavailable database", () => {
    expect(isTransientDbError(new Error("Connection terminated unexpectedly"))).toBe(true);
    expect(isTransientDbError(new Error("timeout exceeded when trying to connect"))).toBe(true);
    expect(isTransientDbError(withCode("read ECONNRESET", "ECONNRESET"))).toBe(true);
    expect(isTransientDbError(withCode("terminating connection due to administrator command", "57P01"))).toBe(true);
    expect(isTransientDbError(withCode("sorry, too many clients already", "53300"))).toBe(true);
    expect(isTransientDbError(withCode("connection failure", "08006"))).toBe(true);
  });

  it("leaves real failures alone", () => {
    expect(isTransientDbError(withCode("duplicate key value", "23505"))).toBe(false);
    expect(isTransientDbError(new Error("Invalid PDF structure"))).toBe(false);
    expect(isTransientDbError("Connection terminated")).toBe(false);
  });
});
