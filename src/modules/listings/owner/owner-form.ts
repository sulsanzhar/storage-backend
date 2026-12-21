import { createHash } from "node:crypto";
import { ALMATY_CENTER, DISTRICTS } from "../../catalog/geo/districts";
import type { Listing, OwnerContacts, OwnerWizardForm } from "../entities/listing.entity";
import { ListingAccessType } from "../enums/listing-access-type.enum";
import { ListingAmenity } from "../enums/listing-amenity.enum";
import { ListingType } from "../enums/listing-type.enum";

/**
 * Wizard vocabulary (src/create/listingForm.js on the frontend) ↔ shared `listings` contract.
 * Pure functions — unit tested in owner-form.spec.ts.
 */

export const WIZARD_TYPES: Record<string, ListingType> = {
  garage: ListingType.GARAGE,
  pantry: ListingType.PANTRY,
  room: ListingType.ROOM,
  box: ListingType.BOX,
  container: ListingType.CONTAINER,
};
export const TYPE_LABEL: Record<string, string> = {
  garage: "Гараж",
  pantry: "Кладовая",
  room: "Комната",
  box: "Мини-склад",
  container: "Контейнер",
};
const CITY_CODES: Record<string, { code: string; lat: number; lng: number }> = {
  Алматы: { code: "Almaty", ...ALMATY_CENTER },
  Астана: { code: "Astana", lat: 51.1694, lng: 71.4491 },
  Шымкент: { code: "Shymkent", lat: 42.3417, lng: 69.5901 },
};
const TERMS: Record<string, number> = { "1 месяц": 1, "3 месяца": 3, "6 месяцев": 6, "1 год": 12 };
const CATALOG_AMENITIES = new Set<string>(Object.values(ListingAmenity));
const WIZARD_AMENITIES = new Set(["h24", "call", "video", "heat", "dry"]);
const CHANNELS = new Set(["call", "whatsapp", "telegram", "chat"]);
const ACCESS = new Set(["meet", "code", "lock"]);

export const STEP_TITLES = ["Основные данные", "Контакты", "Фото и 3D", "Проверка и публикация"];

/** Primitive → string; objects/arrays become "" (never "[object Object]"). */
const text = (v: unknown): string =>
  typeof v === "string" ? v : typeof v === "number" || typeof v === "boolean" ? String(v) : "";
const str = (v: unknown, max: number): string => text(v).trim().slice(0, max);
const digits = (v: unknown): string => text(v).replace(/\D/g, "");

export function parseNumber(v: unknown): number | null {
  const s = text(v).replace(",", ".").trim();
  if (!s) return null;
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export class FormValueError extends Error {
  constructor(
    readonly field: string,
    message: string,
  ) {
    super(message);
  }
}

/** Sanitizes the incoming wizard form. Only known keys are kept; values stay as the user typed. */
export function sanitizeWizardPatch(raw: Record<string, unknown>): {
  form: OwnerWizardForm;
  contacts: OwnerContacts;
} {
  const has = (k: string) => Object.prototype.hasOwnProperty.call(raw, k);
  const form: OwnerWizardForm = {};
  const contacts: OwnerContacts = {};

  if (has("type"))
    form.type = typeof raw.type === "string" && raw.type in WIZARD_TYPES ? raw.type : "";
  if (has("title")) form.title = str(raw.title, 120);
  if (has("city")) form.city = str(raw.city, 60) in CITY_CODES ? str(raw.city, 60) : "Алматы";
  if (has("district")) form.district = str(raw.district, 60);
  if (has("address")) form.address = str(raw.address, 200);
  if (has("area")) {
    const a = parseNumber(raw.area);
    if (a !== null && (a <= 0 || a > 10000))
      throw new FormValueError("area", "Площадь должна быть от 0 до 10 000 м²");
    form.area = str(raw.area, 10);
  }
  if (has("height")) {
    const h = parseNumber(raw.height);
    if (h !== null && (h <= 0 || h > 20))
      throw new FormValueError("height", "Высота должна быть от 0 до 20 м");
    form.height = str(raw.height, 10);
  }
  if (has("price")) form.price = digits(raw.price).slice(0, 9);
  if (has("minTerm"))
    form.minTerm =
      typeof raw.minTerm === "string" && raw.minTerm in TERMS ? raw.minTerm : "1 месяц";
  if (has("amen")) {
    form.amen = (Array.isArray(raw.amen) ? raw.amen : []).filter(
      (a): a is string => typeof a === "string" && WIZARD_AMENITIES.has(a),
    );
  }

  if (has("owner")) contacts.owner = str(raw.owner, 100);
  if (has("phone")) contacts.phone = str(raw.phone, 30);
  if (has("email")) contacts.email = str(raw.email, 120);
  if (has("hours")) contacts.hours = str(raw.hours, 60);
  if (has("channels")) {
    contacts.channels = (Array.isArray(raw.channels) ? raw.channels : []).filter(
      (c): c is string => typeof c === "string" && CHANNELS.has(c),
    );
  }
  if (has("access"))
    contacts.access =
      typeof raw.access === "string" && ACCESS.has(raw.access) ? raw.access : "code";
  if (has("hidePhone")) contacts.hidePhone = Boolean(raw.hidePhone);
  return { form, contacts };
}

const CITY_CODE_TO_RU: Record<string, string> = {
  Almaty: "Алматы",
  Astana: "Астана",
  Shymkent: "Шымкент",
};

const TYPE_TO_WIZARD: Record<string, string> = {
  GARAGE: "garage",
  PANTRY: "pantry",
  ROOM: "room",
  BOX: "box",
  CONTAINER: "container",
  BASEMENT: "pantry",
};

const MIN_TERM_LABEL = (months?: number | null): string => {
  if (!months || months <= 1) return "1 месяц";
  if (months <= 3) return "3 месяца";
  if (months <= 6) return "6 месяцев";
  return "1 год";
};

/** Wizard form as returned to the frontend (same keys as emptyForm() in listingForm.js). */
export function toWizardResponse(
  l: Partial<Listing> & Pick<Listing, "wizardForm" | "ownerContacts">,
) {
  const f = l.wizardForm ?? {};
  const c = l.ownerContacts ?? {};
  const fallbackCity = l.city ? (CITY_CODE_TO_RU[l.city] ?? l.city) : "Алматы";
  const rawDistrict = l.district
    ? (DISTRICTS.find((d) => d.code === l.district)?.label ?? l.district)
    : "";
  const fallbackDistrict = rawDistrict.replace(/^Алматы,\s*/i, "");
  return {
    type: f.type || (l.type ? (TYPE_TO_WIZARD[l.type] ?? "") : ""),
    title: f.title || l.title || "",
    city: f.city || fallbackCity,
    district: f.district || fallbackDistrict,
    address: f.address || l.address || "",
    area: f.area || (l.area != null ? String(l.area) : ""),
    height: f.height || (l.ceilingHeight != null ? String(l.ceilingHeight) : ""),
    price: f.price || (l.priceMonthly != null ? String(l.priceMonthly) : ""),
    minTerm: f.minTerm || MIN_TERM_LABEL(l.minTermMonths),
    amen: f.amen?.length ? f.amen : Array.isArray(l.amenities) ? l.amenities : [],
    owner: c.owner ?? "",
    phone: c.phone ?? "",
    email: c.email ?? "",
    hours: c.hours ?? "",
    channels: c.channels ?? ["chat"],
    access: c.access ?? (l.accessType === ListingAccessType.CALL ? "meet" : "code"),
    hidePhone: c.hidePhone ?? true,
  };
}

function hashUnit(seed: string): number {
  const h = createHash("sha1").update(seed).digest();
  return h.readUInt32BE(0) / 0xffffffff;
}

/** District code + approximate coordinates (district centre with a small stable offset). */
export function locate(city: string | undefined, district: string | undefined, seed: string) {
  const c = CITY_CODES[city ?? "Алматы"] ?? CITY_CODES["Алматы"]!;
  const d =
    c.code === "Almaty"
      ? DISTRICTS.find((x) => x.label === `Алматы, ${district ?? ""} район`)
      : undefined;
  const base = d ?? c;
  return {
    city: c.code,
    district: d?.code ?? (district ? district.toLowerCase() : ""),
    lat: +(base.lat + (hashUnit(`${seed}:lat`) - 0.5) * 0.012).toFixed(6),
    lng: +(base.lng + (hashUnit(`${seed}:lng`) - 0.5) * 0.016).toFixed(6),
  };
}

/**
 * Projects the wizard input onto the typed contract columns. Missing values become neutral
 * placeholders — harmless because drafts are never PUBLISHED and submit validates everything.
 */
export function projectColumns(
  listingId: string,
  f: OwnerWizardForm,
  c: OwnerContacts,
): Partial<Listing> {
  const loc = locate(f.city, f.district, listingId);
  const amen = f.amen ?? [];
  return {
    type: WIZARD_TYPES[f.type ?? ""] ?? ListingType.BOX,
    title: (f.title ?? "").slice(0, 160),
    city: loc.city,
    district: loc.district,
    address: f.address ?? "",
    lat: loc.lat,
    lng: loc.lng,
    area: parseNumber(f.area) ?? 0,
    ceilingHeight: parseNumber(f.height),
    priceMonthly: Number(f.price || 0),
    minTermMonths: TERMS[f.minTerm ?? ""] ?? 1,
    amenities: amen.filter((a) => CATALOG_AMENITIES.has(a)),
    accessType:
      amen.includes("call") || (c.hours ?? "") === "По договорённости"
        ? ListingAccessType.CALL
        : ListingAccessType.SELF,
    description: describe(f, c),
  };
}

const ACCESS_TEXT: Record<string, string> = {
  meet: "Владелец встретит и передаст ключ.",
  code: "Код замка — после оплаты, в чате.",
  lock: "Электронный замок по QR-коду.",
};

export function describe(f: OwnerWizardForm, c: OwnerContacts): string {
  const parts = [
    `${TYPE_LABEL[f.type ?? ""] ?? "Помещение"} ${f.area || "—"} м²${f.district ? `, ${f.district} район` : ""}.`,
    f.height ? `Высота потолка ${f.height} м.` : "",
    c.hours ? `Доступ: ${c.hours.toLowerCase()}.` : "",
    ACCESS_TEXT[c.access ?? ""] ?? "",
  ];
  return parts.filter(Boolean).join(" ");
}

// ---------- 3D freshness ----------

export interface ModelInputs {
  type: string;
  area: number | null;
  height: number | null;
  photos: string[];
}

/** The 3D model is valid only for exactly these inputs. */
export function modelInputs(l: Pick<Listing, "wizardForm" | "mediaIds">): ModelInputs {
  const f = l.wizardForm ?? {};
  return {
    type: f.type ?? "",
    area: parseNumber(f.area),
    height: parseNumber(f.height),
    photos: [...(l.mediaIds ?? [])],
  };
}

export function inputKeyOf(inputs: ModelInputs): string {
  return createHash("sha1").update(JSON.stringify(inputs)).digest("hex");
}

// ---------- validation (mirrors validate() in src/create/listingForm.js) ----------

export type StepErrors = Record<string, string>;
export interface ListingCheck {
  ok: boolean;
  firstStep: number;
  errors: Record<0 | 1 | 2 | 3, StepErrors>;
}

export function validateListing(
  l: Pick<Listing, "wizardForm" | "ownerContacts" | "mediaIds">,
  model: { stale: boolean } | null,
  minPhotos: number,
): ListingCheck {
  const f = l.wizardForm ?? {};
  const c = l.ownerContacts ?? {};
  const errors: ListingCheck["errors"] = { 0: {}, 1: {}, 2: {}, 3: {} };
  if (!(f.type && f.type in WIZARD_TYPES)) errors[0].type = "Выберите тип помещения";
  if ((f.title ?? "").trim().length < 5) errors[0].title = "Минимум 5 символов";
  if (!f.district) errors[0].district = "Выберите район";
  if (!(f.address ?? "").trim()) errors[0].address = "Укажите адрес";
  if (!((parseNumber(f.area) ?? 0) > 0)) errors[0].area = "Укажите площадь";
  if (!(Number(f.price || 0) >= 1000)) errors[0].price = "От 1 000 ₸";

  if ((c.owner ?? "").trim().split(/\s+/).filter(Boolean).length < 2)
    errors[1].owner = "Имя и фамилия";
  if (digits(c.phone).length < 11) errors[1].phone = "Введите номер полностью";
  if (c.email && !/^\S+@\S+\.\S+$/.test(c.email)) errors[1].email = "Проверьте email";
  if (!(c.channels ?? ["chat"]).length) errors[1].channels = "Выберите хотя бы один способ";

  const photos = l.mediaIds?.length ?? 0;
  if (photos < minPhotos)
    errors[2].photos = `Нужно минимум ${minPhotos} фото — загружено ${photos}`;
  else if (!model)
    errors[2].model3d = "Сгенерируйте 3D-модель — после этого объявление можно публиковать";
  else if (model.stale) errors[2].model3d = "Фото или размеры изменились — обновите 3D-модель";

  const firstStep = ([0, 1, 2] as const).find((s) => Object.keys(errors[s]).length > 0) ?? 3;
  return { ok: firstStep === 3, firstStep, errors };
}
