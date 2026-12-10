import { Module } from "@nestjs/common";
import { TypeOrmModule } from "@nestjs/typeorm";
import { User } from "./entities/user.entity";
import { ACCOUNT_RENTALS_PORT, DefaultAccountRentalsPort } from "./ports/account-rentals.port";
import { UsersController } from "./users.controller";
import { UsersService } from "./users.service";

@Module({
  imports: [TypeOrmModule.forFeature([User])],
  controllers: [UsersController],
  providers: [UsersService, { provide: ACCOUNT_RENTALS_PORT, useClass: DefaultAccountRentalsPort }],
  exports: [UsersService, ACCOUNT_RENTALS_PORT],
})
export class UsersModule {}
