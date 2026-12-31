import { Body, Controller, Delete, Get, Param, Patch, Post, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { CurrentUser, InternalOnly, Public } from '@app/authentication';
import { AnyPermission, Permissions, Roles } from '@app/authorization';
import { Permission, RequestUserContext, UserRole } from '@app/common';
import { CatalogService } from './catalog.service';
import {
  BrandQueryDto,
  CreateBrandDto,
  CreateCategoryDto,
  CreateProductDto,
  CreateVariantDto,
  CustomerPositionQueryDto,
  InternalPricingDto,
  ModerateProductDto,
  ProductSearchQueryDto,
  UpdateBrandDto,
  UpdateCategoryDto,
} from './dto/catalog.dto';

@ApiTags('Catalog & Dynamic Variants')
@Controller()
export class CatalogController {
  constructor(private readonly catalogService: CatalogService) {}

  @Public()
  @Get('categories/public')
  @ApiOperation({ summary: 'List active marketplace categories' })
  listCategories() {
    return this.catalogService.listCategories(false);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Get('categories/admin')
  @ApiOperation({ summary: 'Admin list all categories including inactive ones' })
  listCategoriesAdmin() {
    return this.catalogService.listCategories(true);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Post('categories')
  createCategory(@Body() dto: CreateCategoryDto) {
    return this.catalogService.createCategory(dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Patch('categories/:categoryId')
  @ApiOperation({ summary: 'Admin updates category details, parent, image, COD/license rules, or status' })
  updateCategory(
    @Param('categoryId') categoryId: string,
    @Body() dto: UpdateCategoryDto,
  ) {
    return this.catalogService.updateCategory(categoryId, dto);
  }

  @Public()
  @Get('brands/public')
  @ApiOperation({ summary: 'List active brands, optionally filtered by categoryId' })
  listBrands(@Query() query: BrandQueryDto) {
    return this.catalogService.listBrands(query, false);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Get('brands/admin')
  @ApiOperation({ summary: 'Admin list all brands with category filtering' })
  listBrandsAdmin(@Query() query: BrandQueryDto) {
    return this.catalogService.listBrands(query, true);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Post('brands')
  @ApiOperation({ summary: 'Admin creates a category-scoped brand' })
  createBrand(@Body() dto: CreateBrandDto) {
    return this.catalogService.createBrand(dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Patch('brands/:brandId')
  @ApiOperation({ summary: 'Admin updates brand details, logo, active state, or categories' })
  updateBrand(@Param('brandId') brandId: string, @Body() dto: UpdateBrandDto) {
    return this.catalogService.updateBrand(brandId, dto);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Delete('brands/:brandId')
  @ApiOperation({ summary: 'Admin removes a brand and unsets references on products' })
  deleteBrand(@Param('brandId') brandId: string) {
    return this.catalogService.deleteBrand(brandId);
  }

  @Public()
  @Get('products/public')
  @ApiOperation({ summary: 'Search and filter approved marketplace products' })
  searchPublic(@Query() query: ProductSearchQueryDto) {
    return this.catalogService.searchPublicProducts(query);
  }

  @Public()
  @Get('products/public/:productId')
  @ApiOperation({ summary: 'Get product detail with dynamic configurable variants' })
  getPublicDetail(
    @Param('productId') productId: string,
    @Query() position: CustomerPositionQueryDto,
  ) {
    return this.catalogService.getPublicProductDetailFor(productId, position);
  }

  @InternalOnly()
  @Roles(UserRole.SUPER_ADMIN)
  @Post('products/internal/pricing')
  @ApiOperation({ summary: 'Internal: current price, tax and seller of cart items' })
  getPricingInternal(@Body() dto: InternalPricingDto) {
    return this.catalogService.getPricingInternal(dto.items);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('products/vendor/my')
  @ApiOperation({
    summary: 'List authenticated seller products and variants across all approval states',
  })
  listMyVendorProducts(
    @CurrentUser() user: RequestUserContext,
    @Query('approvalStatus') approvalStatus?: string,
    @Query('search') search?: string,
  ): Promise<{ items: Record<string, unknown>[]; countsByStatus: Record<string, number> }> {
    return this.catalogService.listVendorProducts(user, { approvalStatus, search });
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('products/seller/my')
  @ApiOperation({
    summary: 'List authenticated seller products and variants across all approval states',
  })
  listMySellerProducts(
    @CurrentUser() user: RequestUserContext,
    @Query('approvalStatus') approvalStatus?: string,
    @Query('search') search?: string,
  ): Promise<{ items: Record<string, unknown>[]; countsByStatus: Record<string, number> }> {
    return this.catalogService.listVendorProducts(user, { approvalStatus, search });
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Get('products/seller/:productId')
  @ApiOperation({ summary: 'Get single seller-owned product and variants (tenant isolated)' })
  getSellerProductDetail(
    @CurrentUser() user: RequestUserContext,
    @Param('productId') productId: string,
  ): Promise<{ product: Record<string, unknown>; variants: Record<string, unknown>[] }> {
    return this.catalogService.getVendorProductDetail(user, productId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('products/:productId/duplicate')
  @ApiOperation({ summary: 'Duplicate a seller product as an unpublished copy (tenant isolated)' })
  duplicateProduct(@CurrentUser() user: RequestUserContext, @Param('productId') productId: string) {
    return this.catalogService.duplicateVendorProduct(user, productId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Patch('products/:productId')
  updateProduct(
    @CurrentUser() user: RequestUserContext,
    @Param('productId') productId: string,
    @Body() dto: Record<string, unknown>,
  ) {
    return this.catalogService.updateProduct(user, productId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('products')
  @ApiOperation({ summary: 'Seller creates a product listing (tenant isolated)' })
  createProduct(@CurrentUser() user: RequestUserContext, @Body() dto: CreateProductDto) {
    return this.catalogService.createProduct(user, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('products/:productId/variants')
  @ApiOperation({ summary: 'Add dynamic attribute variant with optional variant-specific gallery' })
  addVariant(
    @CurrentUser() user: RequestUserContext,
    @Param('productId') productId: string,
    @Body() dto: CreateVariantDto,
  ) {
    return this.catalogService.addVariant(user, productId, dto);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Delete('products/:productId')
  @ApiOperation({ summary: 'Delete draft/unapproved product or archive approved listing' })
  deleteProduct(@CurrentUser() user: RequestUserContext, @Param('productId') productId: string) {
    return this.catalogService.deleteVendorProduct(user, productId);
  }

  @ApiBearerAuth()
  @Roles(UserRole.VENDOR)
  @Post('products/:productId/delete')
  @ApiOperation({ summary: 'Delete or archive a seller-owned product (tenant isolated)' })
  deleteProductPost(
    @CurrentUser() user: RequestUserContext,
    @Param('productId') productId: string,
  ) {
    return this.catalogService.deleteVendorProduct(user, productId);
  }

  @ApiBearerAuth()
  @Permissions(Permission.PRODUCTS_MODERATE)
  @Get('admin/products')
  @ApiOperation({ summary: 'Admin list products across all approval states for moderation' })
  adminListProducts(
    @Query('approvalStatus') approvalStatus?: string,
    @Query('search') search?: string,
    @Query('page') page?: number,
    @Query('limit') limit?: number,
  ) {
    return this.catalogService.listProductsAdmin({ approvalStatus, search, page, limit });
  }

  @ApiBearerAuth()
  @AnyPermission(Permission.PRODUCTS_APPROVE, Permission.PRODUCTS_MODERATE)
  @Patch('products/:productId/moderation')
  @ApiOperation({ summary: 'Superadmin/Moderator approve, reject, or suspend product listing' })
  moderate(
    @Param('productId') productId: string,
    @Body() dto: ModerateProductDto,
    @CurrentUser() user: RequestUserContext,
  ) {
    return this.catalogService.moderateProduct(productId, dto, user);
  }
}
