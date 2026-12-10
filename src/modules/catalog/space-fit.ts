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
  volume: number;
  defaultCount?: number;
}

const ITEMS: readonly ItemPattern[] = [
  { re: /диван/, volume: 2.5 },
  { re: /шкаф/, volume: 2.4 },
  { re: /коробк|короб/, volume: 0.15 },
  { re: /стиральн/, volume: 0.6 },
  { re: /велосипед|велик/, volume: 1.2 },
  { re: /холодильник/, volume: 1 },
  { re: /кроват|матрас/, volume: 2 },
  { re: /комод/, volume: 0.8 },
  { re: /тумб/, volume: 0.4 },
  { re: /стол(?!ь)/, volume: 0.8 },
  { re: /стул/, volume: 0.3 },
  { re: /кресл/, volume: 0.9 },
  { re: /телевизор/, volume: 0.2 },
  { re: /чемодан/, volume: 0.15 },
  { re: /шин|колес|резин/, volume: 0.12, defaultCount: 4 },
  { re: /лыж|сноуборд/, volume: 0.2 },
  { re: /коляск/, volume: 0.4 },
  { re: /мотоцикл|скутер/, volume: 3 },
  { re: /мешк|сумк/, volume: 0.1 },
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

    const numMatch = lower.match(/(\d+)/);
    const word = lower.split(/\s+/).find((token) => NUMBER_WORDS[token] !== undefined);
    const count = numMatch
      ? Number(numMatch[1])
      : word !== undefined
        ? (NUMBER_WORDS[word] ?? 1)
        : (item.defaultCount ?? 1);

    items.push({ label: capitalize(part), volume: +(item.volume * count).toFixed(1) });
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
