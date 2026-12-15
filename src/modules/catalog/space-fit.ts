import { ListingType } from "../listings/enums/listing-type.enum";

const NUMBER_WORDS: Readonly<Record<string, number>> = {
  один: 1,
  одна: 1,
  одно: 1,
  два: 2,
  две: 2,
  пара: 2,
  три: 3,
  четыре: 4,
  пять: 5,
  шесть: 6,
  семь: 7,
  восемь: 8,
  девять: 9,
  десять: 10,
};

interface ItemPattern {
  re: RegExp;
  label: string;
  volume: number;
  defaultCount?: number;
}

const ITEMS: readonly ItemPattern[] = [
  { re: /диван/, label: "Диван", volume: 2.5 },
  { re: /шкаф/, label: "Шкаф", volume: 2.4 },
  { re: /коробк|короб/, label: "Коробки", volume: 0.15 },
  { re: /стиральн/, label: "Стиральная машина", volume: 0.6 },
  { re: /велосипед|велик/, label: "Велосипед", volume: 1.2 },
  { re: /холодильник/, label: "Холодильник", volume: 1 },
  { re: /кроват|матрас/, label: "Кровать / матрас", volume: 2 },
  { re: /комод/, label: "Комод", volume: 0.8 },
  { re: /тумб/, label: "Тумба", volume: 0.4 },
  { re: /стол(?!ь)/, label: "Стол", volume: 0.8 },
  { re: /стул/, label: "Стулья", volume: 0.3 },
  { re: /кресл/, label: "Кресло", volume: 0.9 },
  { re: /телевизор/, label: "Телевизор", volume: 0.2 },
  { re: /чемодан/, label: "Чемоданы", volume: 0.15 },
  { re: /шин|колес|резин/, label: "Шины / колёса", volume: 0.12, defaultCount: 4 },
  { re: /лыж|сноуборд/, label: "Лыжи / сноуборд", volume: 0.2 },
  { re: /коляск/, label: "Коляска", volume: 0.4 },
  { re: /мотоцикл|скутер/, label: "Мотоцикл / скутер", volume: 3 },
  { re: /мешк|сумк/, label: "Мешки / сумки", volume: 0.1 },
];

const CEILING = 2.2;
const AISLE = 0.415;

export interface SpaceFitRow {
  label: string;
  volume: number;
  share: number;
  isAisle?: boolean;
}

export interface SpaceFitEstimate {
  rows: SpaceFitRow[];
  aisleVolume: number;
  volume: number;
  low: number;
  high: number;
  recommendedTypes: ListingType[];
  hasBulky: boolean;
}

function capitalize(value: string): string {
  return value.charAt(0).toUpperCase() + value.slice(1);
}

function extractAdjacentCount(lower: string, item: ItemPattern): number {
  const match = item.re.exec(lower);
  if (!match) return item.defaultCount ?? 1;

  // Inspect up to 3 words immediately preceding the item keyword so unrelated numbers
  // like "5 м2" or "35000 тенге" are never mistaken for the item count.
  const before = lower.slice(0, match.index).trim();
  const prevTokens = before ? before.split(/\s+/).slice(-3) : [];
  const lastToken = prevTokens[prevTokens.length - 1] ?? "";
  const secondLast = prevTokens[prevTokens.length - 2] ?? "";

  if (/^\d+$/.test(lastToken)) {
    return Math.max(1, Number(lastToken));
  }
  if (/^(шт\.?|штук|штуки)$/.test(lastToken) && /^\d+$/.test(secondLast)) {
    return Math.max(1, Number(secondLast));
  }
  for (let i = prevTokens.length - 1; i >= 0; i--) {
    const token = prevTokens[i]!;
    if (NUMBER_WORDS[token] !== undefined) {
      return NUMBER_WORDS[token];
    }
  }
  return item.defaultCount ?? 1;
}

function formatItemLabel(part: string, item: ItemPattern, count: number): string {
  const words = part.trim().split(/\s+/);
  const looksLikeSentence =
    words.length > 4 ||
    /район|тенге|₸|м2|м²|бокс|гараж|кладов|нужен|нужна|нужно|до\s+\d/i.test(part);
  if (!looksLikeSentence) return capitalize(part);
  return count > 1 ? `${item.label} × ${count}` : item.label;
}

/**
 * Estimates required storage area (low..high m^2) and volume (m^3) from a free-text list of items.
 * Mirrors the frontend spaceFit.js calculation so search "what to store" and assistant fallback agree.
 */
export function estimateSpaceFit(text: string): SpaceFitEstimate | null {
  const parts = text
    .split(/,|;|\sи\s|\n|\./)
    .map((part) => part.trim())
    .filter(Boolean);

  const items: Array<{ label: string; volume: number }> = [];
  for (const part of parts) {
    const lower = part.toLowerCase();
    const item = ITEMS.find((candidate) => candidate.re.test(lower));
    if (!item) continue;

    const count = extractAdjacentCount(lower, item);
    items.push({
      label: formatItemLabel(part, item, count),
      volume: +(item.volume * count).toFixed(1),
    });
  }

  if (items.length === 0) return null;

  const sum = items.reduce((acc, item) => acc + item.volume, 0);
  const aisleVolume = +(sum * AISLE).toFixed(1);
  const totalVolume = sum + aisleVolume;
  const area = totalVolume / CEILING;
  const low = Math.max(1, Math.floor(area));
  const high = low + 2;

  const rawRows: Array<{ label: string; volume: number; isAisle?: boolean }> = [
    ...items,
    { label: "aisle_reserve", volume: aisleVolume, isAisle: true },
  ];
  const maxVolume = Math.max(...rawRows.map((row) => row.volume)) || 1;

  let recommendedTypes: ListingType[];
  if (high <= 4) {
    recommendedTypes = [ListingType.PANTRY, ListingType.BOX];
  } else if (high <= 10) {
    recommendedTypes = [ListingType.BOX, ListingType.GARAGE];
  } else if (high <= 20) {
    recommendedTypes = [ListingType.GARAGE, ListingType.BOX];
  } else {
    recommendedTypes = [ListingType.GARAGE, ListingType.CONTAINER];
  }

  const hasBulky = items.some((item) => /шкаф|кроват|диван/i.test(item.label));

  return {
    rows: rawRows.map((row) => ({
      ...row,
      share: row.volume / (maxVolume * 1.15),
    })),
    aisleVolume,
    volume: Math.round(totalVolume),
    low,
    high,
    recommendedTypes,
    hasBulky,
  };
}
