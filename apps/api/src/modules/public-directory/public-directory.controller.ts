import { Controller, Get, Param, Query } from "@nestjs/common";
import { ApiOperation, ApiQuery, ApiTags } from "@nestjs/swagger";
import { Public } from "../auth/decorators/public.decorator";
import { PublicDirectoryService } from "./public-directory.service";

@ApiTags("public-directory")
@Public()
@Controller("public/services")
export class PublicDirectoryController {
  constructor(
    private readonly publicDirectoryService: PublicDirectoryService,
  ) {}

  @Get()
  @ApiOperation({
    summary: "Browse approved, published workshop services",
  })
  @ApiQuery({ name: "query", required: false })
  @ApiQuery({ name: "categoryId", required: false })
  @ApiQuery({ name: "governorate", required: false })
  async listPublishedServices(
    @Query("query") query?: string,
    @Query("categoryId") categoryId?: string,
    @Query("governorate") governorate?: string,
  ) {
    return this.publicDirectoryService.listPublishedServices({
      query,
      categoryId,
      governorate,
    });
  }

  @Get(":serviceId")
  @ApiOperation({
    summary: "Fetch public approved snapshot for a published service listing",
  })
  async getPublishedServiceById(@Param("serviceId") serviceId: string) {
    return this.publicDirectoryService.getPublishedServiceById(serviceId);
  }
}
