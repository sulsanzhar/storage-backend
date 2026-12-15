import { ListingType } from "../listings/enums/listing-type.enum";
import { estimateSpaceFit } from "./space-fit";

describe("estimateSpaceFit", () => {
  const cases: Array<{
    phrase: string;
    expected: { low: number; high: number; volume: number; hasBulky: boolean } | null;
  }> = [
    {
      phrase: "диван и 10 коробок",
      expected: { low: 2, high: 4, volume: 6, hasBulky: true },
    },
    {
      phrase: "два шкафа, кровать, холодильник",
      expected: { low: 5, high: 7, volume: 11, hasBulky: true },
    },
    {
      phrase: "велосипед",
      expected: { low: 1, high: 3, volume: 2, hasBulky: false },
    },
    {
      phrase: "зимние шины",
      expected: { low: 1, high: 3, volume: 1, hasBulky: false },
    },
    {
      phrase: "20 коробок, 3 чемодана, коляска",
      expected: { low: 2, high: 4, volume: 5, hasBulky: false },
    },
    {
      phrase: "мотоцикл и 4 шины",
      expected: { low: 2, high: 4, volume: 5, hasBulky: false },
    },
    {
      phrase: "диван, шкаф, стиральная машина, стол, 4 стула, 15 коробок",
      expected: { low: 6, high: 8, volume: 14, hasBulky: true },
    },
    {
      phrase: "лыжи и два велосипеда",
      expected: { low: 1, high: 3, volume: 4, hasBulky: false },
    },
    {
      phrase: "пять шкафов, два дивана, три кровати, 30 коробок",
      expected: { low: 17, high: 19, volume: 39, hasBulky: true },
    },
    {
      phrase: "просто текст без вещей",
      expected: null,
    },
  ];

  it.each(cases)("matches frontend spaceFit calculation for '$phrase'", ({ phrase, expected }) => {
    const result = estimateSpaceFit(phrase);
    if (expected === null) {
      expect(result).toBeNull();
      return;
    }

    expect(result).not.toBeNull();
    expect(result!.low).toBe(expected.low);
    expect(result!.high).toBe(expected.high);
    expect(result!.volume).toBe(expected.volume);
    expect(result!.hasBulky).toBe(expected.hasBulky);
  });

  it("recommends larger space types for bulky inventories", () => {
    const small = estimateSpaceFit("велосипед");
    expect(small?.recommendedTypes).toEqual([ListingType.PANTRY, ListingType.BOX]);

    const large = estimateSpaceFit("пять шкафов, два дивана, три кровати, 30 коробок");
    expect(large?.recommendedTypes).toEqual([ListingType.GARAGE, ListingType.BOX]);
  });

  it("extracts clean item labels and ignores unrelated area/price numbers in full sentences", () => {
    const result = estimateSpaceFit(
      "Нужен тёплый бокс в Медеуском районе на 5 м2 для велосипеда и 6 коробок до 35000 тенге",
    );
    expect(result).not.toBeNull();
    expect(result!.rows[0]).toMatchObject({ label: "Велосипед", volume: 1.2 });
    expect(result!.rows[1]).toMatchObject({ label: "Коробки × 6", volume: 0.9 });
  });
});
