import { inAlmaty } from "../../modules/catalog/geo/districts";
import { ListingType } from "../../modules/listings/enums/listing-type.enum";
import { generateDemoCatalog } from "./catalog-data";

describe("generateDemoCatalog", () => {
  it("generates exactly 187 deterministic listings matching frontend distribution", () => {
    const first = generateDemoCatalog();
    const second = generateDemoCatalog();

    expect(first).toHaveLength(187);
    expect(second).toEqual(first);

    const uniqueIds = new Set(first.map((item) => item.id));
    expect(uniqueIds.size).toBe(187);

    // Matches the 128 garage/box 5..20 m^2 minTerm <= 3 guarantee from listings.js
    const matching = first.filter(
      (item) =>
        (item.type === ListingType.GARAGE || item.type === ListingType.BOX) &&
        item.area >= 5 &&
        item.area <= 20 &&
        item.minTermMonths <= 3,
    );
    expect(matching.length).toBe(128);

    // All coordinates fall within Almaty
    expect(first.every((item) => inAlmaty({ lat: item.lat, lng: item.lng }))).toBe(true);
  });
});
