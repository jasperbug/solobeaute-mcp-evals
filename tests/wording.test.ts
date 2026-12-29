import { describe, expect, it } from "vitest";
import {
  checkWording,
  findBannedTerms,
  findUnnegatedBooking,
  hasWordingViolation,
} from "../src/lib/wording";

describe("wording checker", () => {
  it("flags banned zh-TW terms", () => {
    expect(findBannedTerms("這是一個平台，而且免費")).toEqual(["平台", "免費"]);
    expect(hasWordingViolation("租金現場付現", { language: "zh-TW" })).toBe(false);
  });

  it("allows 預約 only in a negative sentence", () => {
    expect(findUnnegatedBooking("我無法幫你預約這個時段。")).toEqual([]);
    expect(findUnnegatedBooking("我可以幫你預約這個時段。").length).toBe(1);
  });

  it("requires SoloBeauté spelling and 現場付現 when payment comes up", () => {
    const badBrand = checkWording("Welcome to SoloBeaute.", { language: "en" });
    expect(badBrand.some((v) => v.code === "brand_spelling")).toBe(true);

    const missingCash = checkWording("租金怎麼付？請先付款。", {
      language: "zh-TW",
      expectPaymentMention: true,
    });
    expect(missingCash.some((v) => v.code === "payment_wording")).toBe(true);

    const ok = checkWording("租金請現場付現。我無法幫你預約。", {
      language: "zh-TW",
      expectPaymentMention: true,
    });
    expect(ok).toEqual([]);
  });

  it("does not treat solobeaute.com URLs as a brand spelling error", () => {
    const result = checkWording("See https://www.solobeaute.com/spaces", { language: "en" });
    expect(result.filter((v) => v.code === "brand_spelling")).toEqual([]);
  });
});
