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
  Query,
  UploadedFile,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { ApiBearerAuth, ApiConsumes, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Roles } from "../../common/decorators/roles.decorator";
import type { Paginated } from "../../common/dto/pagination.dto";
import type { AuthUser } from "../../common/types/auth-user";
import type { SessionResponseDto } from "../auth/dto/session-response.dto";
import type { UploadedFileLike } from "../media/media.service";
import { UserRole } from "../users/enums/user-role.enum";
import {
  type AdminListingItemDto,
  AdminService,
  type AdminStatsDto,
  type AdminUserDetailDto,
  type AdminUserItemDto,
} from "./admin.service";
import {
  AdminListingsQueryDto,
  AdminUpdateListingDto,
  AdminUpdateUserDto,
  AdminUsersQueryDto,
} from "./dto/admin.dto";

@ApiTags("Admin")
@ApiBearerAuth()
@Roles(UserRole.ADMIN)
@Controller("admin")
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get("stats")
  getStats(): Promise<AdminStatsDto> {
    return this.adminService.getStats();
  }

  @Get("users")
  listUsers(@Query() query: AdminUsersQueryDto): Promise<Paginated<AdminUserItemDto>> {
    return this.adminService.listUsers(query);
  }

  @Get("users/:id")
  getUser(@Param("id", ParseUUIDPipe) id: string): Promise<AdminUserDetailDto> {
    return this.adminService.getUserDetail(id);
  }

  @Patch("users/:id")
  updateUser(
    @CurrentUser() admin: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdateUserDto,
  ): Promise<AdminUserDetailDto> {
    return this.adminService.updateUser(admin.id, id, dto);
  }

  @ApiConsumes("multipart/form-data")
  @Post("users/:id/avatar")
  @UseInterceptors(FileInterceptor("file", { limits: { fileSize: 5 * 1024 * 1024 } }))
  uploadUserAvatar(
    @Param("id", ParseUUIDPipe) id: string,
    @UploadedFile() file: UploadedFileLike | undefined,
  ): Promise<AdminUserDetailDto> {
    return this.adminService.uploadUserAvatar(id, file);
  }

  @Delete("users/:id/avatar")
  deleteUserAvatar(@Param("id", ParseUUIDPipe) id: string): Promise<AdminUserDetailDto> {
    return this.adminService.deleteUserAvatar(id);
  }

  @Get("users/:id/sessions")
  listUserSessions(@Param("id", ParseUUIDPipe) id: string): Promise<SessionResponseDto[]> {
    return this.adminService.listUserSessions(id);
  }

  @Delete("users/:id/sessions/:sessionId")
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeUserSession(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("sessionId", ParseUUIDPipe) sessionId: string,
  ): Promise<void> {
    return this.adminService.revokeUserSession(id, sessionId);
  }

  @Delete("users/:id/sessions")
  @HttpCode(HttpStatus.NO_CONTENT)
  revokeAllUserSessions(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.adminService.revokeAllUserSessions(id);
  }

  @Delete("users/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteUser(
    @CurrentUser() admin: AuthUser,
    @Param("id", ParseUUIDPipe) id: string,
  ): Promise<void> {
    return this.adminService.deleteUser(admin.id, id);
  }

  @Get("listings")
  listListings(@Query() query: AdminListingsQueryDto): Promise<Paginated<AdminListingItemDto>> {
    return this.adminService.listListings(query);
  }

  @Patch("listings/:id")
  updateListing(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AdminUpdateListingDto,
  ): Promise<AdminListingItemDto> {
    return this.adminService.updateListing(id, dto);
  }

  @Delete("listings/:id")
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteListing(@Param("id", ParseUUIDPipe) id: string): Promise<void> {
    return this.adminService.deleteListing(id);
  }
}
