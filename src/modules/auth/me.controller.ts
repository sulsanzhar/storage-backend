import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import type { AuthUser } from "../../common/types/auth-user";
import type { UploadedFileLike } from "../media/media.service";
import { UpdateProfileDto } from "../users/dto/update-profile.dto";
import { UserResponseDto } from "../users/dto/user-response.dto";
import { UsersService } from "../users/users.service";
import { AccountAuthService } from "./account-auth.service";
import { ChangePasswordDto } from "./dto/change-password.dto";
import { ConfirmPhoneChangeDto, RequestPhoneChangeDto } from "./dto/phone-change.dto";
import { SessionResponseDto } from "./dto/session-response.dto";
import { SmsRequestResponseDto } from "./dto/sms-request.dto";
import { TokensService } from "./tokens.service";

@ApiTags("Me")
@ApiBearerAuth()
@Controller("me")
export class MeController {
  constructor(
    private readonly usersService: UsersService,
    private readonly accountAuthService: AccountAuthService,
    private readonly tokensService: TokensService,
  ) {}

  @Get()
  async getMe(@CurrentUser() user: AuthUser): Promise<UserResponseDto> {
    return UserResponseDto.fromEntity(await this.usersService.getById(user.id));
  }

  @Patch()
  async updateMe(
    @CurrentUser() user: AuthUser,
    @Body() dto: UpdateProfileDto,
  ): Promise<UserResponseDto> {
    return UserResponseDto.fromEntity(await this.usersService.updateProfile(user.id, dto));
  }

  @ApiConsumes("multipart/form-data")
  @Post("avatar")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadAvatar(
    @CurrentUser() user: AuthUser,
    @UploadedFile() file: UploadedFileLike | undefined,
  ): Promise<UserResponseDto> {
    return this.accountAuthService.uploadAvatar(user.id, file);
  }

  @Delete("avatar")
  deleteAvatar(@CurrentUser() user: AuthUser): Promise<UserResponseDto> {
    return this.accountAuthService.deleteAvatar(user.id);
  }

  @Post("phone/request-change")
  @HttpCode(HttpStatus.OK)
  requestPhoneChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: RequestPhoneChangeDto,
  ): Promise<SmsRequestResponseDto> {
    return this.accountAuthService.requestPhoneChange(user.id, dto);
  }

  @Post("phone/confirm-change")
  @HttpCode(HttpStatus.OK)
  confirmPhoneChange(
    @CurrentUser() user: AuthUser,
    @Body() dto: ConfirmPhoneChangeDto,
  ): Promise<UserResponseDto> {
    return this.accountAuthService.confirmPhoneChange(user.id, dto);
  }

  @Patch("password")
  @HttpCode(HttpStatus.NO_CONTENT)
  changePassword(@CurrentUser() user: AuthUser, @Body() dto: ChangePasswordDto): Promise<void> {
    return this.accountAuthService.changePassword(user.id, dto);
  }

  @Get("sessions")
  listSessions(@CurrentUser() user: AuthUser): Promise<SessionResponseDto[]> {
    return this.tokensService.listActiveSessions(user.id, user.sessionId);
  }

  @Delete("sessions/:sessionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeSession(
    @CurrentUser() user: AuthUser,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
  ): Promise<void> {
    return this.tokensService.revokeSessionForUser(user.id, sessionId);
  }

  @Delete("sessions")
  async revokeOtherSessions(@CurrentUser() user: AuthUser): Promise<{ revokedCount: number }> {
    const revokedCount = await this.tokensService.revokeOtherSessions(user.id, user.sessionId);
    return { revokedCount };
  }

  @Delete()
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteAccount(@CurrentUser() user: AuthUser): Promise<void> {
    return this.accountAuthService.deleteAccount(user.id);
  }
}
