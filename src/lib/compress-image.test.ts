import { describe, expect, it } from "vitest";
import { fitWithin, jpgName, RECEIPT_MAX_EDGE } from "./compress-image";

describe("fitWithin", () => {
  it("giữ nguyên ảnh nhỏ, không phóng to", () => {
    expect(fitWithin(800, 600)).toEqual({ width: 800, height: 600 });
    expect(fitWithin(RECEIPT_MAX_EDGE, 10)).toEqual({ width: RECEIPT_MAX_EDGE, height: 10 });
  });
  it("thu nhỏ theo cạnh dài, giữ tỉ lệ", () => {
    expect(fitWithin(4000, 3000)).toEqual({ width: 1800, height: 1350 });
    // ảnh chụp màn hình điện thoại (dọc)
    expect(fitWithin(1170, 2532)).toEqual({ width: 832, height: 1800 });
  });
  it("không trả về cạnh 0 với ảnh rất dài", () => {
    expect(fitWithin(10, 100000).width).toBeGreaterThanOrEqual(1);
  });
});

describe("jpgName", () => {
  it("đổi đuôi sang .jpg", () => {
    expect(jpgName("IMG_0001.PNG")).toBe("IMG_0001.jpg");
    expect(jpgName("bien.lai.webp")).toBe("bien.lai.jpg");
    expect(jpgName("khongduoi")).toBe("khongduoi.jpg");
    expect(jpgName(".png")).toBe("bien-lai.jpg");
  });
});
