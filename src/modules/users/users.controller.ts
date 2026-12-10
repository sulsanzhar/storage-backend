import { Body, Controller, Get, Param, ParseUUIDPipe, Patch } from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import { PublicUserResponseDto } from "./dto/public-user-response.dto";
import { UpdateProfileDto } from "./dto/update-profile.dto";
import { UserResponseDto } from "./dto/user-response.dto";
import { UsersService } from "./users.service";

@ApiTags("Users")
@Controller("users")
export class UsersController {
  constructor(private readonly usersService: UsersService) {}

  @ApiBearerAuth()
  @Get("me")
  async getMe(@CurrentUser() user: AuthUser): Promise<UserResponseDto> {
    return UserResponseDto.fromEntity(await this.usersService.getById(user.id));
  }

  @ApiBearerAuth()
  @Patch("me")
  async updateMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromEntity(await this.usersService.updateProfile(user.id, dto));
  }

  @Public()
  @Get(":id/public")
  getPublicProfile(@Param("id", ParseUUIDPipe) id: string): Promise<PublicUserResponseDto> {
    return this.usersService.getPublicProfile(id);
  }
}
