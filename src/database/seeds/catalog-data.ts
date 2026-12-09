import {
  ALMATY_CENTER,
  ALMATY_CITY,
  findNearestDistrict,
} from "../../modules/catalog/geo/districts";
import { ListingAccessType } from "../../modules/listings/enums/listing-access-type.enum";
import { ListingType } from "../../modules/listings/enums/listing-type.enum";

export interface DemoOwnerSeed {
  id: string;
  email: string;
  firstName: string;
  lastName: string;
}

export interface DemoListingSeed {
  index: number;
  id: string;
  ownerIndex: number;
  type: ListingType;
  title: string;
  description: string;
  city: string;
  district: string;
  address: string;
  lat: number;
  lng: number;
  area: number;
  ceilingHeight: number;
  priceMonthly: number;
  minTermMonths: number;
  amenities: string[];
  accessType: ListingAccessType;
  instantBooking: boolean;
  verified: boolean;
  coverUrl: string;
  photoUrls: string[];
  demoRating: number;
  demoReviewsCount: number;
  /** Original synthetic distance from listings.js, kept for ML golden-test parity. */
  legacyKm: number;
}

export const DEMO_OWNERS: readonly DemoOwnerSeed[] = [
  {
    id: "00000000-0000-4000-9000-000000000001",
    email: "erlan.demo@storage.local",
    firstName: "Ерлан",
    lastName: "Ахметов",
  },
  {
    id: "00000000-0000-4000-9000-000000000002",
    email: "timur.demo@storage.local",
    firstName: "Тимур",
    lastName: "Жумабаев",
  },
  {
    id: "00000000-0000-4000-9000-000000000003",
    email: "aigerim.demo@storage.local",
    firstName: "Айгерим",
    lastName: "Касымова",
  },
  {
    id: "00000000-0000-4000-9000-000000000004",
    email: "nurlan.demo@storage.local",
    firstName: "Нурлан",
    lastName: "Беков",
  },
  {
    id: "00000000-0000-4000-9000-000000000005",
    email: "madina.demo@storage.local",
    firstName: "Мадина",
    lastName: "Сейткали",
  },
  {
    id: "00000000-0000-4000-9000-000000000006",
    email: "ruslan.demo@storage.local",
    firstName: "Руслан",
    lastName: "Омаров",
  },
];

const DEMO_IMAGES = [
  "/demo/place-1.jpg",
  "/demo/place-2.jpg",
  "/demo/place-3.jpg",
  "/demo/place-4.jpg",
  "/demo/place-5.jpg",
  "/demo/place-6.jpg",
] as const;

type RuListingType = "Гараж" | "Бокс" | "Кладовая" | "Контейнер" | "Комната" | "Подвал";

const RU_TO_TYPE: Readonly<Record<RuListingType, ListingType>> = {
  Гараж: ListingType.GARAGE,
  Бокс: ListingType.BOX,
  Кладовая: ListingType.PANTRY,
  Контейнер: ListingType.CONTAINER,
  Комната: ListingType.ROOM,
  Подвал: ListingType.BASEMENT,
};

const BASE_DISTRICT_BY_INDEX: Readonly<Record<number, string>> = {
  1: "medeu",
  2: "medeu",
  3: "bostandyk",
  4: "almaly",
  5: "bostandyk",
  6: "alatau",
  7: "auezov",
  8: "bostandyk",
};

const BASE_REVIEWS_BY_INDEX: Readonly<Record<number, number>> = {
  1: 32,
  2: 21,
  3: 15,
  4: 18,
  5: 9,
  6: 11,
  7: 6,
  8: 14,
};

interface RawGeneratedListing {
  title: string;
  type: RuListingType;
  area: number;
  address: string;
  km: number;
  rating: number;
  price: number;
  img: string;
  amen: string[];
  extra?: string[];
  access: "self" | "call";
  verified: boolean;
  instant: boolean;
  minTerm: number;
}

const BASE: readonly RawGeneratedListing[] = [
  {
    title: "Гараж 18 м² у Достык Плаза",
    type: "Гараж",
    area: 18,
    address: "пр. Достык 132",
    km: 1.2,
    rating: 4.9,
    price: 45000,
    img: DEMO_IMAGES[1],
    amen: ["h24", "video", "security", "heat"],
    extra: ["dry"],
    access: "self",
    verified: true,
    instant: true,
    minTerm: 1,
  },
  {
    title: "Бокс 7 м², тёплый склад",
    type: "Бокс",
    area: 7,
    address: "ул. Кабанбай батыра 76",
    km: 1.8,
    rating: 4.8,
    price: 32000,
    img: DEMO_IMAGES[0],
    amen: ["h24", "security", "heat"],
    access: "self",
    verified: true,
    instant: false,
    minTerm: 1,
  },
  {
    title: "Гараж 12 м² во дворе",
    type: "Гараж",
    area: 12,
    address: "ул. Тимирязева 42",
    km: 2.4,
    rating: 4.7,
    price: 38000,
    img: DEMO_IMAGES[5],
    amen: ["video"],
    access: "call",
    verified: true,
    instant: false,
    minTerm: 1,
  },
  {
    title: "Бокс 5 м² у метро Абай",
    type: "Бокс",
    area: 5,
    address: "пр. Абая 52",
    km: 2.9,
    rating: 5.0,
    price: 22000,
    img: DEMO_IMAGES[2],
    amen: ["h24", "security"],
    access: "self",
    verified: true,
    instant: true,
    minTerm: 1,
  },
  {
    title: "Кладовая 6 м² в ЖК Нурлы Тау",
    type: "Кладовая",
    area: 6,
    address: "пр. Аль-Фараби 7",
    km: 3.1,
    rating: 4.6,
    price: 19000,
    img: DEMO_IMAGES[3],
    amen: ["video"],
    extra: ["dry"],
    access: "call",
    verified: true,
    instant: false,
    minTerm: 1,
  },
  {
    title: "Контейнер 14 м² на охраняемой",
    type: "Контейнер",
    area: 14,
    address: "мкр. Алгабас, 5",
    km: 6.4,
    rating: 4.8,
    price: 38000,
    img: DEMO_IMAGES[4],
    amen: ["security"],
    extra: ["car"],
    access: "self",
    verified: false,
    instant: true,
    minTerm: 3,
  },
  {
    title: "Сухая комната 10 м²",
    type: "Комната",
    area: 10,
    address: "ул. Жандосова 58",
    km: 3.6,
    rating: 4.9,
    price: 35000,
    img: DEMO_IMAGES[0],
    amen: ["heat", "h24"],
    access: "call",
    verified: true,
    instant: false,
    minTerm: 1,
  },
  {
    title: "Гараж 20 м² с ямой",
    type: "Гараж",
    area: 20,
    address: "ул. Розыбакиева 247",
    km: 4.0,
    rating: 4.7,
    price: 41000,
    img: DEMO_IMAGES[1],
    amen: ["power", "video"],
    access: "self",
    verified: true,
    instant: false,
    minTerm: 1,
  },
];

const STREETS = [
  "ул. Сатпаева",
  "ул. Толе би",
  "пр. Райымбека",
  "ул. Жибек Жолы",
  "ул. Наурызбай батыра",
  "ул. Байзакова",
  "ул. Гагарина",
  "пр. Назарбаева",
  "ул. Шевченко",
  "ул. Манаса",
  "ул. Ауэзова",
  "мкр. Самал-2",
  "мкр. Коктем-1",
  "ул. Курмангазы",
  "ул. Богенбай батыра",
  "ул. Байтурсынова",
  "ул. Желтоксан",
  "мкр. Орбита-3",
  "ул. Утеген батыра",
] as const;

const NOTES: Readonly<Record<RuListingType, readonly string[]>> = {
  Гараж: [
    "в кооперативе",
    "с воротами-роллетами",
    "рядом с домом",
    "у парка",
    "в паркинге ЖК",
    "кирпичный",
  ],
  Бокс: ["на складе", "с климат-контролем", "у метро", "в бизнес-центре", "с кодовым замком"],
  Кладовая: ["в ЖК", "в подвале дома", "на этаже", "у лифта"],
  Контейнер: ["на охраняемой площадке", "у трассы", "на базе"],
  Комната: ["в частном доме", "в офисе", "на первом этаже"],
  Подвал: ["в частном доме", "сухой", "с отдельным входом"],
};

const AMEN = ["heat", "h24", "video", "lift", "security", "power"] as const;

const ADDRESS_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  "пр. Достык 132": [43.23607, 76.95886],
  "ул. Кабанбай батыра 76": [43.25019, 76.95531],
  "ул. Тимирязева 42": [43.22537, 76.91049],
  "пр. Абая 52": [43.23976, 76.9133],
  "пр. Аль-Фараби 7": [43.22752, 76.9378],
  "мкр. Алгабас, 5": [43.308, 76.836],
  "ул. Жандосова 58": [43.2304, 76.89698],
  "ул. Розыбакиева 247": [43.20136, 76.89292],
  "ул. Бекмаханова 93": [43.34364, 76.97334],
  "ул. Илийская 12": [43.2674, 76.9497],
};

const STREET_COORDS: Readonly<Record<string, readonly [number, number]>> = {
  "ул. Сатпаева": [43.23393, 76.88189],
  "ул. Толе би": [43.24503, 76.85239],
  "пр. Райымбека": [43.27044, 76.94371],
  "ул. Жибек Жолы": [43.2605, 76.9405],
  "ул. Наурызбай батыра": [43.23498, 76.93899],
  "ул. Байзакова": [43.24674, 76.91234],
  "ул. Гагарина": [43.21441, 76.83232],
  "пр. Назарбаева": [43.22489, 76.95296],
  "ул. Шевченко": [43.24539, 76.93211],
  "ул. Манаса": [43.24453, 76.90797],
  "ул. Ауэзова": [43.25233, 76.90229],
  "мкр. Самал-2": [43.20644, 76.95186],
  "мкр. Коктем-1": [43.23231, 76.91833],
  "ул. Курмангазы": [43.24453, 76.94544],
  "ул. Богенбай батыра": [43.25346, 76.95008],
  "ул. Байтурсынова": [43.241, 76.9285],
  "ул. Желтоксан": [43.24596, 76.94084],
  "мкр. Орбита-3": [43.19687, 76.87214],
  "ул. Утеген батыра": [43.22736, 76.87445],
};

function mulberry32(initialSeed: number): () => number {
  let seed = initialSeed;
  return () => {
    seed |= 0;
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateBatch(
  count: number,
  rand: () => number,
  options: { types: readonly RuListingType[]; minArea: number; maxArea: number; maxTerm: number },
): RawGeneratedListing[] {
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(rand() * arr.length)]!;

  return Array.from({ length: count }, () => {
    const type = pick(options.types);
    const area = Math.round(options.minArea + rand() * (options.maxArea - options.minArea));
    const km = +(3 + rand() * 7).toFixed(1);
    const pro = rand() < 0.4;
    const amen = pro
      ? ["heat", "h24", "security", ...["video", "lift", "power"].filter(() => rand() < 0.5)]
      : AMEN.filter(() => rand() < 0.3);
    // Advance RNG for angle to stay 1:1 in sync with listings.js sequence
    void rand();
    const title = `${type === "Бокс" ? "Бокс" : type} ${area} м² ${pick(NOTES[type])}`;
    const address = `${pick(STREETS)} ${Math.floor(rand() * 250) + 1}`;
    const rating = +(4.3 + rand() * 0.7).toFixed(1);
    const price = Math.round((area * (1600 + rand() * 1800) + 6000) / 1000) * 1000;
    const img = pick(DEMO_IMAGES);
    const extra = rand() < 0.3 ? ["dry"] : rand() < 0.2 ? ["car"] : [];
    const access: "self" | "call" = pro || rand() < 0.5 ? "self" : "call";
    const verified = pro || rand() < 0.7;
    const instant = rand() < 0.4;
    const minTerm = rand() < 0.85 ? 1 : options.maxTerm;

    return {
      title,
      type,
      area,
      address,
      km,
      rating,
      price,
      img,
      amen,
      extra,
      access,
      verified,
      instant,
      minTerm,
    };
  });
}

function deterministicListingUuid(index: number): string {
  return `00000000-0000-4000-8000-${String(index).padStart(12, "0")}`;
}

export function generateDemoCatalog(): DemoListingSeed[] {
  const rand = mulberry32(20261014);
  const baseMatching = BASE.filter(
    (item) =>
      (item.type === "Гараж" || item.type === "Бокс") &&
      item.area >= 5 &&
      item.area <= 20 &&
      item.minTerm <= 3,
  ).length;

  const matching = generateBatch(128 - baseMatching, rand, {
    types: ["Гараж", "Бокс", "Бокс"],
    minArea: 5,
    maxArea: 20,
    maxTerm: 3,
  });

  const others = [
    ...generateBatch(26, rand, {
      types: ["Кладовая", "Комната", "Подвал", "Контейнер"],
      minArea: 3,
      maxArea: 30,
      maxTerm: 6,
    }),
    ...generateBatch(14, rand, {
      types: ["Гараж", "Бокс"],
      minArea: 22,
      maxArea: 60,
      maxTerm: 6,
    }),
    ...generateBatch(8, rand, {
      types: ["Бокс"],
      minArea: 1,
      maxArea: 4,
      maxTerm: 3,
    }),
    ...generateBatch(6, rand, {
      types: ["Контейнер"],
      minArea: 20,
      maxArea: 45,
      maxTerm: 12,
    }),
  ];

  for (const item of others) {
    if (item.type === "Контейнер" && item.area > 40) {
      item.price = Math.max(item.price, 52000);
    }
  }

  others.push(
    {
      title: "Контейнер 45 м² на базе",
      type: "Контейнер",
      area: 45,
      address: "ул. Бекмаханова 93",
      km: 7.8,
      rating: 4.6,
      price: 48000,
      img: DEMO_IMAGES[4],
      amen: ["security", "h24"],
      extra: ["car"],
      access: "self",
      verified: true,
      instant: true,
      minTerm: 1,
    },
    {
      title: "Контейнер 42 м² у трассы",
      type: "Контейнер",
      area: 42,
      address: "ул. Илийская 12",
      km: 9.1,
      rating: 4.5,
      price: 46000,
      img: DEMO_IMAGES[0],
      amen: ["security"],
      extra: ["car"],
      access: "self",
      verified: true,
      instant: false,
      minTerm: 1,
    },
  );

  const coordRand = mulberry32(43238);
  const combined = [...BASE, ...matching, ...others];

  return combined.map((raw, zeroIdx) => {
    const index = zeroIdx + 1;
    const exact = ADDRESS_COORDS[raw.address];
    let lat: number;
    let lng: number;
    if (exact) {
      lat = exact[0];
      lng = exact[1];
    } else {
      const streetKey = Object.keys(STREET_COORDS).find((street) => raw.address.startsWith(street));
      const baseCoords = streetKey
        ? STREET_COORDS[streetKey]!
        : ([ALMATY_CENTER.lat, ALMATY_CENTER.lng] as const);
      lat = +(baseCoords[0] + (coordRand() - 0.5) * 0.016).toFixed(5);
      lng = +(baseCoords[1] + (coordRand() - 0.5) * 0.022).toFixed(5);
    }

    const district = BASE_DISTRICT_BY_INDEX[index] ?? findNearestDistrict({ lat, lng }).code;
    const amenities = Array.from(new Set([...raw.amen, ...(raw.extra ?? [])]));
    const secondImg = DEMO_IMAGES[index % DEMO_IMAGES.length]!;
    const thirdImg = DEMO_IMAGES[(index + 2) % DEMO_IMAGES.length]!;
    const photoUrls = Array.from(new Set([raw.img, secondImg, thirdImg]));
    const demoReviewsCount = BASE_REVIEWS_BY_INDEX[index] ?? 4 + ((index * 7) % 19);
    const ceilingHeight = raw.type === "Кладовая" ? 2.4 : raw.type === "Гараж" ? 2.8 : 2.6;

    return {
      index,
      id: deterministicListingUuid(index),
      ownerIndex: (index - 1) % DEMO_OWNERS.length,
      type: RU_TO_TYPE[raw.type],
      title: raw.title,
      description: `${raw.title}. ${raw.address}, ${ALMATY_CITY}. Площадь ${raw.area} м², минимальный срок аренды от ${raw.minTerm} мес.`,
      city: ALMATY_CITY,
      district,
      address: raw.address,
      lat,
      lng,
      area: raw.area,
      ceilingHeight,
      priceMonthly: raw.price,
      minTermMonths: raw.minTerm,
      amenities,
      accessType: raw.access === "self" ? ListingAccessType.SELF : ListingAccessType.CALL,
      instantBooking: raw.instant,
      verified: raw.verified,
      coverUrl: raw.img,
      photoUrls,
      demoRating: raw.rating,
      demoReviewsCount,
      legacyKm: raw.km,
    };
  });
}
