import { Module } from "@nestjs/common";
import { ConfigModule, ConfigService } from "@nestjs/config";
import { APP_FILTER, APP_GUARD } from "@nestjs/core";
import { ThrottlerGuard, ThrottlerModule } from "@nestjs/throttler";
import { LoggerModule } from "nestjs-pino";
import { AllExceptionsFilter } from "./common/errors/all-exceptions.filter";
import { JwtAuthGuard } from "./common/guards/jwt-auth.guard";
import { RolesGuard } from "./common/guards/roles.guard";
import { type Env, validateEnv } from "./config/env";
import { DatabaseModule } from "./database/database.module";
import { AdminModule } from "./modules/admin/admin.module";
import { AssistantModule } from "./modules/assistant/assistant.module";
import { AuthModule } from "./modules/auth/auth.module";
import { BookingsModule } from "./modules/bookings/bookings.module";
import { CatalogModule } from "./modules/catalog/catalog.module";
import { ChatsModule } from "./modules/chats/chats.module";
import { FavoritesModule } from "./modules/favorites/favorites.module";
import { HealthModule } from "./modules/health/health.module";
import { ListingsModule } from "./modules/listings/listings.module";
import { OwnerListingsModule } from "./modules/listings/owner/owner-listings.module";
import { MediaModule } from "./modules/media/media.module";
import { NotificationsModule } from "./modules/notifications/notifications.module";
import { PaymentsModule } from "./modules/payments/payments.module";
import { PayoutsModule } from "./modules/payouts/payouts.module";
import { PricingModule } from "./modules/pricing/pricing.module";
import { RealtimeModule } from "./modules/realtime/realtime.module";
import { RentalsModule } from "./modules/rentals/rentals.module";
import { ReviewsModule } from "./modules/reviews/reviews.module";
import { UsersModule } from "./modules/users/users.module";

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true, cache: true, validate: validateEnv }),
    LoggerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => {
        const nodeEnv = config.get("NODE_ENV", { infer: true });
        const isDev = nodeEnv === "development";
        return {
          pinoHttp: {
            level: nodeEnv === "test" ? "silent" : isDev ? "debug" : "info",
            transport: isDev ? { target: "pino-pretty", options: { singleLine: true } } : undefined,
            redact: ["req.headers.authorization", "req.headers.cookie"],
            ...(isDev && {
              serializers: {
                req: (req: { id: unknown; method: string; url: string }) => ({
                  id: req.id,
                  method: req.method,
                  url: req.url,
                }),
                res: (res: { statusCode: number }) => ({ statusCode: res.statusCode }),
              },
            }),
          },
        };
      },
    }),
    ThrottlerModule.forRoot([{ ttl: 60_000, limit: 100 }]),
    DatabaseModule,
    RealtimeModule,
    HealthModule,
    MediaModule,
    AuthModule,
    UsersModule,
    ListingsModule,
    OwnerListingsModule,
    CatalogModule,
    FavoritesModule,
    ReviewsModule,
    PricingModule,
    AssistantModule,
    BookingsModule,
    PaymentsModule,
    RentalsModule,
    PayoutsModule,
    NotificationsModule,
    ChatsModule,
    AdminModule,
  ],
  providers: [
    // Order matters: rate limit first, then authenticate, then check roles.
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
