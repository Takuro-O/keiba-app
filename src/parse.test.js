import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { parseShutuba } from "./parse.js";

const text = readFileSync(new URL("./__fixtures__/shutuba.txt", import.meta.url), "utf-8");

describe("parseShutuba", () => {
  const r = parseShutuba(text);
  it("頭数・出走・取消・オッズの数を読み取る", () => {
    expect(r.horses.length).toBe(16);
    expect(r.runners).toBe(15);
    expect(r.scratched).toBe(1);
    expect(r.withOdds).toBe(15);
  });
  it("取消馬を scratched にする", () => {
    expect(r.horses.find(h => h.num === 2).scratched).toBe(true);
  });
  it("馬名・単勝・複勝下限を読み取る", () => {
    const h = r.horses.find(h => h.num === 12);
    expect(h.name).toBe("ジーネキング");
    expect(Number(h.odds)).toBe(3.6);
    expect(Number(h.fukuLow)).toBe(1.2);
  });
  it("読み取れない文字列はエラーにする", () => {
    expect(() => parseShutuba("こんにちは")).toThrow();
  });
});
