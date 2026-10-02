import type { INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import request from "supertest";
import type { App } from "supertest/types";
import { DataSource } from "typeorm";
import { AppModule } from "../src/app.module";
import { configureApp } from "../src/app.setup";
import type { ErrorResponse } from "../src/common/errors/all-exceptions.filter";
import type { AuthResponseDto } from "../src/modules/auth/dto/auth-response.dto";

// Requires a running database (`npm run db:up`); uses DATABASE_URL from .env.
describe("App (e2e)", () => {
  let app: INestApplication<App>;
  const email = `e2e-${Date.now()}@example.com`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();
    await app.get(DataSource).runMigrations();
  });

  afterAll(async () => {
    await app.get(DataSource).query("DELETE FROM users WHERE email = $1", [email]);
    await app.close();
  });

  it("GET /health is public", () => {
    return request(app.getHttpServer())
      .get("/health")
      .expect(200)
      .expect({ status: "ok", database: "up" });
  });

  it("protected routes return UNAUTHORIZED without a token", async () => {
    const response = await request(app.getHttpServer()).get("/api/v1/users/me").expect(401);
    expect(response.body).toMatchObject({ statusCode: 401, code: "UNAUTHORIZED" });
  });

  it("invalid input returns VALIDATION_FAILED with field details", async () => {
    const response = await request(app.getHttpServer())
      .post("/api/v1/auth/register")
      .send({ email: "not-an-email", password: "short" })
      .expect(400);

    const body = response.body as ErrorResponse;
    expect(body.code).toBe("VALIDATION_FAILED");
    expect(body.details).toEqual(
      expect.arrayContaining([expect.objectContaining({ field: "email" })]),
    );
  });

  it("register → profile → refresh → reuse of the old refresh token", async () => {
    const server = app.getHttpServer();

    const registered = await request(server)
      .post("/api/v1/auth/register")
      .send({ email, password: "Password123!", firstName: "Aigerim", lastName: "Nurlanova" })
      .expect(201);
    const { accessToken, refreshToken } = registered.body as AuthResponseDto;

    await request(server)
      .get("/api/v1/users/me")
      .set("Authorization", `Bearer ${accessToken}`)
      .expect(200)
      .expect((response) => {
        expect(response.body).toMatchObject({ email, firstName: "Aigerim" });
        expect(response.body).not.toHaveProperty("passwordHash");
      });

    await request(server).post("/api/v1/auth/refresh").send({ refreshToken }).expect(200);

    const reused = await request(server)
      .post("/api/v1/auth/refresh")
      .send({ refreshToken })
      .expect(401);
    expect(reused.body).toMatchObject({ code: "AUTH_INVALID_REFRESH_TOKEN" });
  });
});
