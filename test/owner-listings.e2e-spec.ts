import { randomBytes } from "node:crypto";
import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { DataSource } from "typeorm";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import type { AuthResponseDto } from "../src/modules/auth/dto/auth-response.dto";
import { MEDIA_PORT, type MediaPort } from "../src/modules/catalog/ports/integration.ports";
import {
  RoomVisionService,
  type VisionResult,
} from "../src/modules/listings/owner/room-vision.service";

/**
 * Amirzhan's module, following «Как проверить» from the task: upload 3 photos, close & reopen the
 * draft, build 3D, change the area → publishing blocked, regenerate, approve as moderator,
 * a second user sees the same photos and shelves in Sanzhar's public catalog card.
 * Requires PostgreSQL + DATABASE_URL (same as the other e2e specs).
 */
interface PhotoBody {
  mediaId: string;
  url: string;
  isCover: boolean;
}
interface ModelBody {
  source: string;
  version: number;
  stale: boolean;
  room: { door: string; wallColor: string; area: number };
  fixtures: unknown[];
}
interface ListingBody {
  id: string;
  status: string;
  form: { price: string; amen: string[]; owner: string };
  currentStep: number;
  photos: PhotoBody[];
  check: { firstStep: number };
  model3d: ModelBody;
  moderation: { reasons: string[] };
  insights: unknown;
}
interface MediaBody {
  mediaId: string;
  url: string;
  position: number;
}
interface ErrorBody {
  code: string;
  details: { step: number };
}
interface CardBody {
  photoUrls: string[];
  room3d: { room: unknown; fixtures: unknown[] };
  district: string;
  type: string;
  price: number;
}
interface Res {
  body: unknown;
}
const listingOf = (r: Res) => (r.body as { listing: ListingBody }).listing;
const listingsOf = (r: Res) => (r.body as { listings: ListingBody[] }).listings;
const mediaOf = (r: Res) => (r.body as { media: MediaBody }).media;
const modelOf = (r: Res) => (r.body as { model3d: ModelBody }).model3d;
const errOf = (r: Res) => r.body as ErrorBody;

const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const JPG = Buffer.from([0xff, 0xd8, 0xff, 0xe0]);
const HEIC = Buffer.concat([
  Buffer.from([0, 0, 0, 0x18]),
  Buffer.from("ftypheic"),
  Buffer.alloc(8),
]);
const image = (sig = PNG, size = 2048) => Buffer.concat([sig, randomBytes(size)]);

const FORM = {
  type: "garage",
  title: "Тёплый гараж у Достык Плаза",
  city: "Алматы",
  district: "Медеуский",
  address: "пр. Достык 132",
  area: "18",
  height: "2.5",
  price: "45 000",
  minTerm: "1 месяц",
  amen: ["h24", "video", "bogus"],
  owner: "Ерлан Ахметов",
  phone: "+7 701 555 56 78",
  email: "erlan@example.com",
  channels: ["chat", "call"],
  access: "code",
  hidePhone: true,
};
const CV = {
  analyzed: 3,
  wallColor: "#8a7a6a",
  floorColor: "#555555",
  metal: false,
  rollUp: true,
  warm: true,
};
const AI: VisionResult = {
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
    ceiling_height_m: 2.5,
    objects: ["стеллаж", "шины"],
    summary: "Кирпичный гараж со стеллажами",
  },
  model: "Gemini · test",
};

describe("Owner listings, media, room3d & moderation (e2e)", () => {
  let app: INestApplication<App>;
  let dataSource: DataSource;
  const vision = { analyze: jest.fn<Promise<VisionResult>, unknown[]>() };
  const stamp = Date.now();
  const emails = {
    owner: `e2e-owner-${stamp}@example.com`,
    renter: `e2e-renter-${stamp}@example.com`,
    admin: `e2e-admin-${stamp}@example.com`,
  };
  const tokens: Record<string, string> = {};
  const ids: Record<string, string> = {};

  const http = () => request(app.getHttpServer());
  const as = (who: string) => ({ Authorization: `Bearer ${tokens[who]}` });
  const upload = (
    who: string,
    listingId: string,
    buf: Buffer,
    extra: Record<string, string> = {},
    name = "p.png",
  ) => {
    let r = http()
      .post("/api/v1/media")
      .set(as(who))
      .field("purpose", "listing")
      .field("listingId", listingId);
    for (const [k, v] of Object.entries(extra)) r = r.field(k, v);
    return r.attach("file", buf, { filename: name, contentType: "image/png" });
  };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
      .overrideProvider(RoomVisionService)
      .useValue(vision)
      .compile();
    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    dataSource = app.get(DataSource);
    await dataSource.runMigrations();

    for (const [who, email] of Object.entries(emails)) {
      const res = await http()
        .post("/api/v1/auth/register")
        .send({
          email,
          password: "Password123!",
          firstName: who === "admin" ? "Дана" : "Ерлан",
          lastName: "Тест",
        })
        .expect(201);
      const auth = res.body as AuthResponseDto;
      ids[who] = auth.user.id;
      tokens[who] = auth.accessToken;
    }
    // Moderation is ADMIN-only until a MODERATOR role exists; re-login to get a token with the new role.
    await dataSource.query(`UPDATE users SET role = 'ADMIN' WHERE id = $1`, [ids.admin]);
    const relog = await http()
      .post("/api/v1/auth/login")
      .send({ email: emails.admin, password: "Password123!" })
      .expect(200);
    tokens.admin = (relog.body as AuthResponseDto).accessToken;
  });

  afterAll(async () => {
    if (dataSource?.isInitialized) {
      await dataSource.query("DELETE FROM users WHERE email = ANY($1)", [Object.values(emails)]);
    }
    if (app) await app.close();
  });

  let listingId = "";
  let media: string[] = [];
  let modelV2: ModelBody | null = null;

  it("creates a draft, autosaves the form and the step; only the owner can see it", async () => {
    await http().post("/api/v1/owner/listings").send({}).expect(401);

    let res = await http()
      .post("/api/v1/owner/listings")
      .set(as("owner"))
      .send({ form: { type: "garage" } })
      .expect(201);
    listingId = listingOf(res).id;
    expect(listingOf(res).status).toBe("DRAFT");
    expect(listingOf(res).form.owner).toBe("Ерлан Тест");

    res = await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ form: FORM, currentStep: 2 })
      .expect(200);
    const l = listingOf(res);
    expect(l.form.price).toBe("45000");
    expect(l.form.amen).toEqual(["h24", "video"]);
    expect(l.currentStep).toBe(2);

    await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ form: { area: "-3" } })
      .expect(400);
    await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("renter"))
      .send({ form: { title: "hack" } })
      .expect(404);
    await http().get(`/api/v1/owner/listings/${listingId}`).set(as("renter")).expect(404);
    // Draft is not in Sanzhar's catalog
    await http().get(`/api/v1/listings/${listingId}`).expect(404);
  });

  it("uploads 3 photos with permanent ids, enforces limits and privacy", async () => {
    media = [];
    for (let i = 0; i < 3; i++) {
      const res = await upload("owner", listingId, image(i === 1 ? JPG : PNG)).expect(201);
      const m = mediaOf(res);
      expect(m.url).toMatch(/^\/api\/v1\/media\/[0-9a-f-]{36}\?exp=\d+&sig=/);
      media.push(m.mediaId);
    }
    await upload("owner", listingId, image(PNG, 10 * 1024 * 1024 + 10)).expect(413);
    const heic = await upload("owner", listingId, HEIC, {}, "x.heic").expect(415);
    expect(errOf(heic).code).toBe("MEDIA_HEIC_NOT_CONVERTED");
    await upload("owner", listingId, Buffer.from("not an image at all, really")).expect(415);
    await upload("renter", listingId, image()).expect(404);

    await http().get(`/api/v1/media/${media[0]}`).expect(403);
    const owned = await http()
      .get(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .expect(200);
    const signed = listingOf(owned).photos[0]!.url;
    await http().get(signed).expect(200);
    await http()
      .get(signed.replace(/sig=[^&]+/, "sig=forged"))
      .expect(403);
  });

  it("reopens the draft on the saved step with the same photos", async () => {
    const res = await http()
      .get(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .expect(200);
    const l = listingOf(res);
    expect(l.currentStep).toBe(2);
    expect(l.photos.map((p) => p.mediaId)).toEqual(media);
    expect(l.photos[0]!.isCover).toBe(true);
    expect(l.check.firstStep).toBe(2);
  });

  it("builds 3D; a changed area blocks publishing until the model is regenerated", async () => {
    let res = await http()
      .post(`/api/v1/owner/listings/${listingId}/submit`)
      .set(as("owner"))
      .send({ confirmRights: true })
      .expect(409);
    expect(errOf(res).code).toBe("MODEL3D_REQUIRED");

    vision.analyze.mockResolvedValueOnce({ ai: null, aiError: "no_key" });
    res = await http()
      .post("/api/v1/room3d")
      .set(as("owner"))
      .send({ listingId, images: ["aGVsbG8="], cv: { ...CV, wallColor: "javascript:alert(1)" } })
      .expect(201);
    let m = modelOf(res);
    expect(m.source).toBe("cv");
    expect(m.version).toBe(1);
    expect(m.room.door).toBe("roll-up");
    expect(m.room.wallColor).toMatch(/^#[0-9a-f]{6}$/);

    await http()
      .post("/api/v1/room3d")
      .set(as("renter"))
      .send({ listingId, images: [] })
      .expect(404);

    res = await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ form: { area: "20" } })
      .expect(200);
    expect(listingOf(res).model3d.stale).toBe(true);
    res = await http()
      .post(`/api/v1/owner/listings/${listingId}/submit`)
      .set(as("owner"))
      .send({ confirmRights: true })
      .expect(409);
    expect(errOf(res).code).toBe("MODEL3D_STALE");
    expect(errOf(res).details.step).toBe(2);

    // A partial order never drops photos (autosave racing an upload).
    res = await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ photos: [media[1]] })
      .expect(200);
    expect(listingOf(res).photos.map((p) => p.mediaId)).toEqual([media[1], media[0], media[2]]);

    vision.analyze.mockResolvedValueOnce(AI);
    res = await http()
      .post("/api/v1/room3d")
      .set(as("owner"))
      .send({ listingId, images: ["aGVsbG8="], cv: CV })
      .expect(201);
    m = modelOf(res);
    expect(m.source).toBe("ai");
    expect(m.version).toBe(2);
    expect(m.fixtures.length).toBeGreaterThan(0);
    expect(m.room.area).toBe(20);
    modelV2 = m;
  });

  it("submits for moderation; the listing is locked while being reviewed", async () => {
    let res = await http()
      .post(`/api/v1/owner/listings/${listingId}/submit`)
      .set(as("owner"))
      .send({ confirmRights: false })
      .expect(400);
    expect(errOf(res).code).toBe("LISTING_RIGHTS_NOT_CONFIRMED");
    res = await http()
      .post(`/api/v1/owner/listings/${listingId}/submit`)
      .set(as("owner"))
      .send({ confirmRights: true })
      .expect(200);
    expect(listingOf(res).status).toBe("MODERATION");

    res = await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ form: { title: "Во время проверки" } })
      .expect(409);
    expect(errOf(res).code).toBe("LISTING_LOCKED");
    await upload("owner", listingId, image()).expect(409);
  });

  it("moderation is protected; reject needs a reason; fix & resubmit; approve publishes", async () => {
    await http()
      .post(`/api/v1/moderation/${listingId}/decision`)
      .set(as("renter"))
      .send({ decision: "approve" })
      .expect(403);
    await http().get("/api/v1/moderation/queue").set(as("owner")).expect(403);

    await dataSource.query("UPDATE users SET role = 'MODERATOR' WHERE id = $1", [ids.owner]);
    const moderator = await http()
      .post("/api/v1/auth/login")
      .send({ email: emails.owner, password: "Password123!" })
      .expect(200);
    await http()
      .post("/api/v1/moderation/" + listingId + "/decision")
      .set("Authorization", "Bearer " + (moderator.body as AuthResponseDto).accessToken)
      .send({ decision: "approve" })
      .expect(403);
    await dataSource.query("UPDATE users SET role = 'USER' WHERE id = $1", [ids.owner]);

    let res = await http().get("/api/v1/moderation/queue").set(as("admin")).expect(200);
    expect(listingsOf(res).some((l) => l.id === listingId)).toBe(true);
    // Moderator gets signed photo URLs for a private draft
    const queued = listingsOf(res).find((l) => l.id === listingId)!;
    await http().get(queued.photos[0]!.url).expect(200);

    res = await http()
      .post(`/api/v1/moderation/${listingId}/decision`)
      .set(as("admin"))
      .send({ decision: "reject" })
      .expect(400);
    expect(errOf(res).code).toBe("LISTING_REJECT_REASON_REQUIRED");
    res = await http()
      .post(`/api/v1/moderation/${listingId}/decision`)
      .set(as("admin"))
      .send({ decision: "reject", reasons: ["Неверный адрес"], comment: "Уточните номер дома" })
      .expect(200);
    expect(listingOf(res).status).toBe("REJECTED");

    res = await http().get("/api/v1/owner/listings").set(as("owner")).expect(200);
    const mine = listingsOf(res).find((l) => l.id === listingId)!;
    expect(mine.moderation.reasons).toEqual(["Неверный адрес"]);
    expect(mine.insights).toEqual(
      expect.objectContaining({ views: 0, requests: [], tenant: null }),
    );

    res = await http()
      .patch(`/api/v1/owner/listings/${listingId}`)
      .set(as("owner"))
      .send({ form: { address: "пр. Достык 132/1" } })
      .expect(200);
    expect(listingOf(res).status).toBe("DRAFT");
    expect(listingOf(res).model3d.stale).toBe(false);
    await http()
      .post(`/api/v1/owner/listings/${listingId}/submit`)
      .set(as("owner"))
      .send({ confirmRights: true })
      .expect(200);

    res = await http()
      .post(`/api/v1/moderation/${listingId}/decision`)
      .set(as("admin"))
      .send({ decision: "approve" })
      .expect(200);
    expect(listingOf(res).status).toBe("PUBLISHED");
    await http()
      .post(`/api/v1/moderation/${listingId}/decision`)
      .set(as("admin"))
      .send({ decision: "approve" })
      .expect(409);
  });

  it("a second user sees the same photos and shelves in Sanzhar's public catalog", async () => {
    const res = await http().get(`/api/v1/listings/${listingId}`).set(as("renter")).expect(200);
    const card = res.body as CardBody;
    expect(card.photoUrls).toEqual(
      [media[1], media[0], media[2]].map((id) => `/api/v1/media/${id}`),
    );
    expect(card.room3d.fixtures).toEqual(modelV2!.fixtures);
    expect(card.room3d.room).toEqual(modelV2!.room);
    expect(card.district).toBe("medeu");
    expect(card.type).toBe("GARAGE");
    expect(card.price).toBe(45000);
    await http().get(card.photoUrls[0]!).expect(200); // published photos are public

    const list = await http()
      .get("/api/v1/listings?district=medeu&types=GARAGE&limit=50")
      .expect(200);
    expect(
      (list.body as { items: Array<{ id: string }> }).items.some((i) => i.id === listingId),
    ).toBe(true);
  });

  it("hides and republishes; hidden photos become private again", async () => {
    await http().post(`/api/v1/owner/listings/${listingId}/hide`).set(as("owner")).expect(200);
    await http().get(`/api/v1/listings/${listingId}`).expect(404);
    await http().get(`/api/v1/media/${media[0]}`).expect(403);
    const preview = await http()
      .get(`/api/v1/owner/listings/${listingId}/preview`)
      .set(as("owner"))
      .expect(200);
    expect((preview.body as { preview: boolean }).preview).toBe(true);
    const res = await http()
      .post(`/api/v1/owner/listings/${listingId}/publish`)
      .set(as("owner"))
      .expect(200);
    expect(listingOf(res).status).toBe("PUBLISHED");
  });

  it("replaces and deletes photos, caps at 15, deletes the listing", async () => {
    let res = await http()
      .post("/api/v1/owner/listings")
      .set(as("owner"))
      .send({ form: FORM })
      .expect(201);
    const id2 = listingOf(res).id;
    const m2: string[] = [];
    for (let i = 0; i < 3; i++)
      m2.push(mediaOf(await upload("owner", id2, image()).expect(201)).mediaId);

    res = await upload("owner", id2, image(JPG), { replaceMediaId: m2[1]! }).expect(201);
    expect(mediaOf(res).position).toBe(1);
    const replaced = mediaOf(res).mediaId;
    await http().delete(`/api/v1/media/${m2[0]}`).set(as("renter")).expect(404);
    await http().delete(`/api/v1/media/${m2[0]}`).set(as("owner")).expect(204);
    res = await http().get(`/api/v1/owner/listings/${id2}`).set(as("owner")).expect(200);
    expect(listingOf(res).photos.map((p) => p.mediaId)).toEqual([replaced, m2[2]]);

    for (let i = 0; i < 13; i++) await upload("owner", id2, image(PNG, 64)).expect(201);
    res = await upload("owner", id2, image(PNG, 64)).expect(409);
    expect(errOf(res).code).toBe("LISTING_TOO_MANY_PHOTOS");

    await http().delete(`/api/v1/owner/listings/${id2}`).set(as("owner")).expect(204);
    await http().get(`/api/v1/owner/listings/${id2}`).set(as("owner")).expect(404);
  });

  it("implements Sanzhar's MEDIA_PORT for reviews and the assistant", async () => {
    const res = await http()
      .post("/api/v1/media")
      .set(as("renter"))
      .field("purpose", "review")
      .attach("file", image(JPG), { filename: "r.jpg", contentType: "image/jpeg" })
      .expect(201);
    const reviewMedia = mediaOf(res).mediaId;
    await http().get(mediaOf(res).url).expect(200); // review photos are public

    const port = app.get<MediaPort>(MEDIA_PORT);
    await expect(port.validateOwnedMedia(ids.renter!, [reviewMedia], "review")).resolves.toEqual([
      `/api/v1/media/${reviewMedia}`,
    ]);
    await expect(
      port.validateOwnedMedia(ids.owner!, [reviewMedia], "review"),
    ).rejects.toBeDefined();
    await expect(
      port.validateOwnedMedia(ids.renter!, [reviewMedia], "assistant"),
    ).rejects.toBeDefined();
    const buffers = await port.readMediaBuffers([reviewMedia]);
    expect(buffers[0]?.mimeType).toBe("image/jpeg");

    await http()
      .post("/api/v1/media")
      .set(as("renter"))
      .field("purpose", "nope")
      .attach("file", image(), "x.png")
      .expect(400);
  });
});
