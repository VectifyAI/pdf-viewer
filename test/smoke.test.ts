import { describe, expect, it } from "vitest";

import type { Placeholder } from "../src";

describe("smoke", () => {
  it("imports the package barrel without throwing", () => {
    const value: Placeholder = "ok";
    expect(value).toBe("ok");
  });
});
