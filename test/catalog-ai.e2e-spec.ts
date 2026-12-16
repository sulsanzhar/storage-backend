import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { DataSource } from "typeorm";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import type { AuthResponseDto } from "../src/modules/auth/dto/auth-response.dto";
import { Listing } from "../src/modules/listings/entities/listing.entity";
import { ListingAccessType } from "../src/modules/listings/enums/listing-access-type.enum";
import { ListingStatus } from "../src/modules/listings/enums/listing-status.enum";
import { ListingType } from "../src/modules/listings/enums/listing-type.enum";

describe("Catalog, Favorites, Reviews, Pricing & Assistant (e2e)", () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  let accessToken: string;
  let userId: string;
  let publishedListingId: string;
  let draftListingId: string;
  const email = `e2e-catalog-${Date.now()}@example.com`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    dataSource = app.get(DataSource);
    await dataSource.runMigrations();
    await app.init();

    const registerRes = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email, password: "Password123!", firstName: "Sanzhar", lastName: "Test" })
      .expect(201);

    const auth = registerRes.body as AuthResponseDto;
    accessToken = auth.accessToken;
    userId = auth.user.id;

    const listingsRepo = dataSource.getRepository(Listing);
    const published = await listingsRepo.save(
      listingsRepo.create({
        ownerId: userId,
        status: ListingStatus.PUBLISHED,
        type: ListingType.BOX,
        title: "E2E Box 10 m²",
        description: "Dry e2e test box",
        city: "Almaty",
        district: "medeu",
        address: "Dostyk 100",
        lat: 43.236,
        lng: 76.958,
        area: 10,
        ceilingHeight: 2.6,
        priceMonthly: 28000,
        minTermMonths: 1,
        amenities: ["heat", "h24"],
        accessType: ListingAccessType.SELF,
        instantBooking: true,
        verified: true,
        coverUrl: "/demo/place-1.jpg",
        photoUrls: ["/demo/place-1.jpg"],
        publishedAt: new Date(),
      }),
    );
    publishedListingId = published.id;

    const draft = await listingsRepo.save(
      listingsRepo.create({
        ownerId: userId,
        status: ListingStatus.DRAFT,
        type: ListingType.GARAGE,
        title: "E2E Hidden Draft",
        description: "Should not appear in catalog",
        city: "Almaty",
        district: "medeu",
        address: "Dostyk 101",
        lat: 43.237,
        lng: 76.959,
        area: 15,
        ceilingHeight: 2.8,
        priceMonthly: 35000,
        minTermMonths: 1,
        amenities: ["video"],
        accessType: ListingAccessType.CALL,
        instantBooking: false,
        verified: false,
        coverUrl: null,
        photoUrls: [],
        publishedAt: null,
      }),
    );
    draftListingId = draft.id;
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.query("DELETE FROM users WHERE email = $1", [email]);
    }
    if (app) {
      await app.close();
    }
  });

  it("public GET /api/v1/listings returns published listings, hides drafts, and paginates", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/listings?district=medeu&types=BOX&page=1&limit=12")
      .expect(200);

    const body = res.body as {
      items: Array<{ id: string }>;
      meta: { page: number; limit: number; total: number; totalPages: number };
    };
    expect(body.items.some((item) => item.id === publishedListingId)).toBe(true);
    expect(body.items.some((item) => item.id === draftListingId)).toBe(false);
    expect(body.meta.page).toBe(1);
    expect(body.meta.limit).toBe(12);
    expect(body.meta.totalPages).toBe(Math.ceil(body.meta.total / 12));
  });

  it("GET /api/v1/listings returns empty-state suggestions when filters yield 0 results", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/listings?priceMax=100&types=BOX")
      .expect(200);

    const body = res.body as {
      items: unknown[];
      meta: { total: number };
      suggestions: Array<{ code: string; count: number }>;
    };
    expect(body.meta.total).toBe(0);
    expect(body.items).toHaveLength(0);
    expect(body.suggestions.length).toBeGreaterThan(0);
    expect(body.suggestions[0]!.count).toBeGreaterThan(0);
  });

  it("GET /api/v1/listings/facets returns city totals and per-type counts", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/listings/facets?city=Almaty")
      .expect(200);

    const body = res.body as { city: string; total: number; byType: Record<string, number> };
    expect(body.city).toBe("Almaty");
    expect(body.total).toBeGreaterThanOrEqual(1);
    expect(body.byType.BOX).toBeGreaterThanOrEqual(1);
  });

  it("GET /api/v1/listings/map respects bbox filter", async () => {
    const res = await request(app.getHttpServer())
      .get("/api/v1/listings/map?bbox=43.20,76.90,43.26,76.98")
      .expect(200);
    const pins = res.body as Array<{ id: string }>;
    expect(pins.some((p) => p.id === publishedListingId)).toBe(true);
  });

  it("GET /api/v1/listings/:id returns 404 for draft and public card for published", async () => {
    await request(app.getHttpServer()).get(`/api/v1/listings/${draftListingId}`).expect(404);

    const res = await request(app.getHttpServer())
      .get(`/api/v1/listings/${publishedListingId}`)
      .expect(200);
    expect(res.body).toMatchObject({ id: publishedListingId, title: "E2E Box 10 m²" });
    const owner = (res.body as { owner: Record<string, unknown> }).owner;
    expect(owner).not.toHaveProperty("email");
    expect(owner).not.toHaveProperty("phone");
    expect(owner).not.toHaveProperty("passwordHash");
  });

  it("GET /api/v1/listings/:id/similar returns up to 4 similar listings excluding self", async () => {
    const res = await request(app.getHttpServer())
      .get(`/api/v1/listings/${publishedListingId}/similar`)
      .expect(200);

    const items = res.body as Array<{ id: string; matchPct: number }>;
    expect(items.length).toBeLessThanOrEqual(4);
    expect(items.every((item) => item.id !== publishedListingId)).toBe(true);
  });

  it("favorites endpoints require JWT, are idempotent, and unlock sort=for_you", async () => {
    const server = app.getHttpServer();
    await request(server).get("/api/v1/me/favorites").expect(401);

    await request(server)
      .put(`/api/v1/me/favorites/${publishedListingId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(204);
    await request(server)
      .put(`/api/v1/me/favorites/${publishedListingId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(204);

    const idsRes = await request(server)
      .get("/api/v1/me/favorites/ids")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect((idsRes.body as { ids: string[] }).ids).toEqual([publishedListingId]);

    const forYouRes = await request(server)
      .get("/api/v1/listings?sort=for_you&limit=5")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(forYouRes.body).toMatchObject({ forYouAvailable: true });

    const detailAuthRes = await request(server)
      .get(`/api/v1/listings/${publishedListingId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200);
    expect(detailAuthRes.body).toMatchObject({ isFavorite: true });

    await request(server)
      .delete(`/api/v1/me/favorites/${publishedListingId}`)
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(204);
  });

  it("charges once and serializes renewal against a competing booking", async () => {
    const server = app.getHttpServer();
    const register = async (prefix: string) => {
      const res = await request(server)
        .post("/api/v1/auth/register")
        .send({
          email: prefix + email,
          password: "Password123!",
          firstName: "Alex",
          lastName: "Test",
        })
        .expect(201);
      return "Bearer " + (res.body as AuthResponseDto).accessToken;
    };
    const tenant = await register("tenant");
    const competitor = await register("other");
    const post = (path: string, body: object, auth = tenant) =>
      request(server)
        .post("/api/v1/" + path)
        .set("Authorization", auth)
        .send(body);
    const startDate = new Date(Date.now() + 7 * 86400000).toISOString().slice(0, 10);
    const input = { listingId: publishedListingId, startDate, months: 1, agreeToContract: true };
    const booking = (await post("bookings", input).expect(201)).body as {
      id: string;
      endDate: string;
    };
    const payment = {
      bookingId: booking.id,
      method: "CARD_3DS",
      idempotencyKey: crypto.randomUUID(),
    };
    const paid = (await post("payments", payment).expect(201)).body as {
      rentalId: string;
      status: string;
    };
    expect(paid.status).toBe("PAID");
    expect(paid.rentalId).toBeTruthy();
    expect((await post("payments", payment).expect(201)).body).toEqual(paid);
    await post("rentals/lifecycle/tick", {}).expect(403);
    const results = await Promise.all([
      post("rentals/" + paid.rentalId + "/extend", { months: 1 }),
      post("bookings", { ...input, startDate: booking.endDate }, competitor),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    const winner = results.findIndex((r) => r.status === 201);
    const next = results[winner]?.body as { id: string };
    const auth = winner === 0 ? tenant : competitor;
    await post("payments", { ...payment, bookingId: next.id }, auth).expect(409);
    const renewal = await post(
      "payments",
      { ...payment, bookingId: next.id, idempotencyKey: crypto.randomUUID() },
      auth,
    ).expect(201);
    expect(renewal.body).toMatchObject({ status: "PAID" });
    expect((renewal.body as { rentalId: string }).rentalId).toBeTruthy();
    await request(server)
      .get("/api/v1/rentals/" + paid.rentalId)
      .set("Authorization", tenant)
      .expect(200)
      .expect((res) => {
        expect(res.body).toMatchObject({ endDate: booking.endDate });
      });
  });
  it("POST /api/v1/price-estimates validates input and returns Ridge estimate when trained", async () => {
    const repo = dataSource.getRepository(Listing);
    const sample = await repo.findOneByOrFail({ id: publishedListingId });
    await repo.save(
      Array.from({ length: 30 }, (_, i) =>
        repo.create({
          ...sample,
          id: crypto.randomUUID(),
          title: `Training box ${i}`,
          area: i + 2,
          priceMonthly: 8000 + 2000 * i,
        }),
      ),
    );
    const server = app.getHttpServer();
    await request(server)
      .post("/api/v1/price-estimates")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ type: "BOX", area: -5 })
      .expect(400);

    const res = await request(server)
      .post("/api/v1/price-estimates")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ type: "BOX", area: 10, amenities: ["heat", "h24"], district: "medeu" })
      .expect(200);

    const body = res.body as {
      price: number;
      low: number;
      high: number;
      modelVersion: number;
      sampleSize: number;
    };
    expect(body.price).toBeGreaterThan(0);
    expect(body.low).toBeLessThanOrEqual(body.price);
    expect(body.high).toBeGreaterThanOrEqual(body.price);
    expect(body.modelVersion).toBeGreaterThanOrEqual(1);
    expect(body.sampleSize).toBeGreaterThanOrEqual(30);
  });

  it("POST /api/v1/assistant requires JWT and falls back to local with real DB matches", async () => {
    const server = app.getHttpServer();
    await request(server).post("/api/v1/assistant").send({ text: "диван и 5 коробок" }).expect(401);

    const res = await request(server)
      .post("/api/v1/assistant")
      .set("Authorization", `Bearer ${accessToken}`)
      .send({ text: "диван и 5 коробок", district: "medeu" })
      .expect(200);

    const body = res.body as {
      source: string;
      aiError: string;
      fit: { low: number; high: number };
      found: unknown[];
    };
    expect(body.source).toBe("local");
    expect(body.aiError).toBe("AI_NO_PROVIDER");
    expect(body.fit.low).toBeGreaterThanOrEqual(1);
    expect(body.found.length).toBeGreaterThan(0);
  });
});
