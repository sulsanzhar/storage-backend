import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from "@nestjs/common";
import { ApiBearerAuth, ApiTags } from "@nestjs/swagger";
import { CurrentUser } from "../../common/decorators/current-user.decorator";
import { Public } from "../../common/decorators/public.decorator";
import { type Paginated, PaginationQueryDto } from "../../common/dto/pagination.dto";
import type { AuthUser } from "../../common/types/auth-user";
import { CreateReviewDto } from "./dto/create-review.dto";
import type { ReviewResponseDto } from "./dto/review-response.dto";
import { ReviewsService } from "./reviews.service";

@ApiTags("reviews")
@Controller()
export class ReviewsController {
  constructor(private readonly reviewsService: ReviewsService) {}

  @Public()
  @Get("listings/:id/reviews")
  listForListing(
    @Param("id", ParseUUIDPipe) listingId: string,
    @Query() query: PaginationQueryDto,
  ): Promise<Paginated<ReviewResponseDto>> {
    return this.reviewsService.listByListing(listingId, query);
  }

  @ApiBearerAuth()
  @Post("reviews")
  @HttpCode(HttpStatus.CREATED)
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateReviewDto): Promise<ReviewResponseDto> {
    return this.reviewsService.create(user.id, dto);
  }
}
