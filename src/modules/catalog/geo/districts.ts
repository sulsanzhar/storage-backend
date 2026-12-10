import { distanceKm, type GeoPoint } from "./haversine";

export const ALMATY_CITY = "Almaty";

export const ALMATY_CENTER: GeoPoint = { lat: 43.2389, lng: 76.9286 };

export interface DistrictInfo extends GeoPoint {
  code: string;
  city: string;
  label: string;
}

export const DISTRICTS: readonly DistrictInfo[] = [
  { code: "medeu", city: ALMATY_CITY, label: "Алматы, Медеуский район", lat: 43.2425, lng: 76.969 },
  {
    code: "bostandyk",
    city: ALMATY_CITY,
    label: "Алматы, Бостандыкский район",
    lat: 43.218,
    lng: 76.905,
  },
  {
    code: "almaly",
    city: ALMATY_CITY,
    label: "Алматы, Алмалинский район",
    lat: 43.248,
    lng: 76.915,
  },
  {
    code: "auezov",
    city: ALMATY_CITY,
    label: "Алматы, Ауэзовский район",
    lat: 43.225,
    lng: 76.85,
  },
  {
    code: "zhetysu",
    city: ALMATY_CITY,
    label: "Алматы, Жетысуский район",
    lat: 43.283,
    lng: 76.937,
  },
  {
    code: "turksib",
    city: ALMATY_CITY,
    label: "Алматы, Турксибский район",
    lat: 43.327,
    lng: 76.96,
  },
  {
    code: "alatau",
    city: ALMATY_CITY,
    label: "Алматы, Алатауский район",
    lat: 43.29,
    lng: 76.845,
  },
  {
    code: "nauryzbay",
    city: ALMATY_CITY,
    label: "Алматы, Наурызбайский район",
    lat: 43.19,
    lng: 76.8,
  },
];

export function findDistrictByCode(code: string): DistrictInfo | undefined {
  const normalized = code.trim().toLowerCase();
  return DISTRICTS.find((district) => district.code === normalized);
}

export function findDistrictByLabel(label: string): DistrictInfo | undefined {
  const normalized = label.trim().toLowerCase();
  return DISTRICTS.find((district) => district.label.toLowerCase() === normalized);
}

export function findNearestDistrict(point: GeoPoint): DistrictInfo {
  let nearest = DISTRICTS[0]!;
  let minDistance = distanceKm(point, nearest);
  for (let i = 1; i < DISTRICTS.length; i++) {
    const candidate = DISTRICTS[i]!;
    const dist = distanceKm(point, candidate);
    if (dist < minDistance) {
      minDistance = dist;
      nearest = candidate;
    }
  }
  return nearest;
}

export function inAlmaty(point: GeoPoint): boolean {
  return distanceKm(point, ALMATY_CENTER) < 30;
}
