import { ListingAccessType } from "../enums/listing-access-type.enum";
import { ListingType } from "../enums/listing-type.enum";
import {
  inputKeyOf,
  locate,
  modelInputs,
  projectColumns,
  sanitizeWizardPatch,
  validateListing,
} from "./owner-form";
import { buildRoom, roomFromAnalysis, sanitizeCv, validateRoom } from "./room-builder";

describe("owner-form", () => {
  it("keeps only known wizard keys and values", () => {
    const { form, contacts } = sanitizeWizardPatch({
      type: "garage",
      price: "45 000 ₸",
      amen: ["h24", "bogus", 1],
      channels: ["chat", "pigeon"],
      title: { toString: () => "x" },
      hacker: true,
    });
    expect(form).toEqual({ type: "garage", price: "45000", amen: ["h24"], title: "" });
    expect(contacts).toEqual({ channels: ["chat"] });
    expect(() => sanitizeWizardPatch({ area: "-1" })).toThrow("Площадь");
  });

  it("projects the wizard onto the shared listings contract", () => {
    const cols = projectColumns(
      "seed",
      {
        type: "container",
        district: "Медеуский",
        area: "14,5",
        height: "",
        price: "38000",
        minTerm: "3 месяца",
        amen: ["call", "dry"],
      },
      { hours: "Круглосуточно" },
    );
    expect(cols).toMatchObject({
      type: ListingType.CONTAINER,
      city: "Almaty",
      district: "medeu",
      area: 14.5,
      ceilingHeight: null,
      priceMonthly: 38000,
      minTermMonths: 3,
      amenities: ["dry"],
      accessType: ListingAccessType.CALL,
    });
    const a = locate("Алматы", "Медеуский", "x");
    expect(a).toEqual(locate("Алматы", "Медеуский", "x"));
    expect(Math.abs(a.lat - 43.2425)).toBeLessThan(0.01);
  });

  it("ties the model to type, area, height and ordered photos", () => {
    const base = {
      wizardForm: { type: "box", area: "7", height: "2.4" },
      mediaIds: ["a", "b", "c"],
    };
    const key = inputKeyOf(modelInputs(base));
    expect(
      inputKeyOf(modelInputs({ ...base, wizardForm: { ...base.wizardForm, title: "new" } })),
    ).toBe(key);
    expect(
      inputKeyOf(modelInputs({ ...base, wizardForm: { ...base.wizardForm, area: "8" } })),
    ).not.toBe(key);
    expect(inputKeyOf(modelInputs({ ...base, mediaIds: ["b", "a", "c"] }))).not.toBe(key);
  });

  it("reports the first step with errors", () => {
    const listing = {
      wizardForm: {
        type: "box",
        title: "Бокс 7 м²",
        district: "Медеуский",
        address: "Абая 1",
        area: "7",
        price: "20000",
      },
      ownerContacts: { owner: "Ерлан Ахметов", phone: "+7 701 555 56 78", channels: ["chat"] },
      mediaIds: ["a", "b", "c"],
    };
    expect(validateListing(listing, null, 3).firstStep).toBe(2);
    expect(validateListing(listing, { stale: true }, 3).errors[2].model3d).toMatch(/обновите/);
    expect(validateListing(listing, { stale: false }, 3).ok).toBe(true);
    expect(
      validateListing({ ...listing, mediaIds: ["a"] }, { stale: false }, 3).errors[2].photos,
    ).toMatch(/минимум 3/);
  });
});

describe("room-builder", () => {
  it("matches the frontend buildRoom formulas", () => {
    const r = buildRoom({ kind: "garage", area: 18 });
    expect(r).toMatchObject({ width: 3, depth: 6, height: 2.5, door: "swing-gate", area: 18 });
    expect(buildRoom({ kind: "container", area: 14 }).width).toBe(2.35);
  });

  it("drops invalid local analysis and places shelves from AI", () => {
    expect(sanitizeCv({ wallColor: "red", analyzed: 99, metal: "yes" })).toEqual({
      analyzed: 0,
      wallColor: null,
      floorColor: null,
      metal: false,
      rollUp: false,
      warm: false,
    });
    const { room, fixtures } = roomFromAnalysis({
      wizardType: "garage",
      area: 20,
      height: 2.5,
      cv: sanitizeCv({}),
      ai: {
        wall_material: "brick",
        wall_color: "#b9a493",
        floor_material: "concrete",
        floor_color: "#9a9a96",
        door: "swing-gate",
        shelves: true,
        window: false,
        light: "cold",
        aspect: 2,
        ceiling_height_m: 0,
        objects: [],
        summary: "",
      },
    });
    expect(fixtures.length).toBeGreaterThan(0);
    expect(validateRoom(room, fixtures)).toBe(true);
    expect(validateRoom({ ...room, wall: "lava" }, fixtures)).toBe(false);
  });
});
