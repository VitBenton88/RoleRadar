import { describe, expect, it } from "vitest";
import { errorMessage } from "@/lib/errors";

describe("errorMessage", () => {
  it("reads an Error's message and turns anything else thrown into text", () => {
    expect(errorMessage(new Error("HTTP 503"))).toBe("HTTP 503");
    expect(errorMessage("plain string")).toBe("plain string");
    expect(errorMessage({ code: 42 })).toBe("[object Object]");
    expect(errorMessage(undefined)).toBe("undefined");
  });
});
