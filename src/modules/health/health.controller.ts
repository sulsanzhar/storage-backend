import { Controller, Get, HttpStatus, VERSION_NEUTRAL } from "@nestjs/common";
import { ApiTags } from "@nestjs/swagger";
import { SkipThrottle } from "@nestjs/throttler";
import { DataSource } from "typeorm";
import { Public } from "../../common/decorators/public.decorator";
import { AppException } from "../../common/errors/app.exception";
import { ErrorCode } from "../../common/errors/error-code";

@ApiTags("Health")
@Public()
@SkipThrottle()
@Controller({ path: "health", version: VERSION_NEUTRAL })
export class HealthController {
  constructor(private readonly dataSource: DataSource) {}

  /** Liveness and database connectivity check for Docker and uptime monitors. */
  @Get()
  async check(): Promise<{ status: "ok"; database: "up" }> {
    try {
      await this.dataSource.query("SELECT 1");
    } catch {
      throw new AppException(
        HttpStatus.SERVICE_UNAVAILABLE,
        ErrorCode.SERVICE_UNAVAILABLE,
        "Database is unavailable",
      );
    }
    return { status: "ok", database: "up" };
  }
}
