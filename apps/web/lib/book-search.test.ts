import { describe, expect, it } from "vitest";
import { bookResourceRank, coreBookTitle, isBookResourceTitle } from "./book-search";

describe("book resource title filtering", () => {
  it("keeps title matches for the agent and ranks ebook evidence ahead of video results", () => {
    expect(isBookResourceTitle("《三体》刘慈欣 EPUB+PDF", "三体")).toBe(true);
    expect(isBookResourceTitle("三体 电视剧 2023 4K", "三体")).toBe(true);
    expect(bookResourceRank("《三体》刘慈欣 EPUB+PDF", "三体")).toBeGreaterThan(bookResourceRank("三体 电视剧 2023 4K", "三体"));
    expect(isBookResourceTitle("早逝白月光 电子书", "三体")).toBe(false);
    expect(isBookResourceTitle("三体（刘慈欣）.azw3", "三体")).toBe(true);
  });
});

describe("core book title", () => {
  it("strips trailing volume suffixes from Douban titles", () => {
    expect(coreBookTitle("青之芦苇 1-5")).toBe("青之芦苇");
    expect(coreBookTitle("青之芦苇（1-5）")).toBe("青之芦苇");
    expect(coreBookTitle("三体 第1卷")).toBe("三体");
    expect(coreBookTitle("三体 第一册")).toBe("三体");
    expect(coreBookTitle("三体 第1-3卷")).toBe("三体");
    expect(coreBookTitle("三体 上册")).toBe("三体");
    expect(coreBookTitle("三体（全三册）")).toBe("三体");
    expect(coreBookTitle("三体 2")).toBe("三体");
  });

  it("keeps titles that are themselves numeric or Latin", () => {
    expect(coreBookTitle("1984")).toBe("1984");
    expect(coreBookTitle("1Q84")).toBe("1Q84");
    expect(coreBookTitle("Catch 22")).toBe("Catch 22");
    expect(coreBookTitle("三体")).toBe("三体");
  });

  it("matches resources by core title but ranks exact-volume titles first", () => {
    expect(isBookResourceTitle("青之芦苇 全集漫画", "青之芦苇 1-5")).toBe(true);
    expect(isBookResourceTitle("早逝白月光 电子书", "青之芦苇 1-5")).toBe(false);
    expect(bookResourceRank("青之芦苇 1-5 漫画", "青之芦苇 1-5"))
      .toBeGreaterThan(bookResourceRank("青之芦苇 全集漫画", "青之芦苇 1-5"));
  });
});
