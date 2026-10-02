import { type INestApplication, ValidationPipe, VersioningType } from "@nestjs/common";
import { validationExceptionFactory } from "./common/errors/validation-exception.factory";

/** HTTP setup shared by `main.ts` and e2e tests, so tests hit the same routes and validation. */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix("api", { exclude: ["health"] });
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: "1" });
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      exceptionFactory: validationExceptionFactory,
    }),
  );
}
