import { describe, expect, it } from "vitest";

import { isEmail, VERIFICATION_CODE_LENGTH } from "../lib/credential-form";

describe("credential-form", () => {
  it.each(["user@example.com", "first.last+tag@sub.example.co"])("accepts %s", (value) => {
    expect(isEmail(value)).toBe(true);
  });

  it.each(["", "user", "user@example", "user @example.com", "user@example.com "])("rejects %s", (value) => {
    expect(isEmail(value)).toBe(false);
  });

  it("keeps the verification code at six digits", () => {
    expect(VERIFICATION_CODE_LENGTH).toBe(6);
  });
});
