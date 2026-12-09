import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type CategoryDocument = HydratedDocument<Category>;

@Schema({ timestamps: true, collection: 'catalog_categories' })
export class Category {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, lowercase: true })
  slug!: string;

  @Prop({ type: String, default: null, index: true })
  parentCategoryId!: string | null;

  @Prop({ type: String, default: null })
  imageUrl!: string | null;

  @Prop({ default: false })
  restrictedLicenseRequired!: boolean;

  @Prop({ default: true })
  codAllowed!: boolean;

  @Prop({ default: true })
  isActive!: boolean;
}
export const CategorySchema = SchemaFactory.createForClass(Category);

export type BrandDocument = HydratedDocument<Brand>;

@Schema({ timestamps: true, collection: 'catalog_brands' })
export class Brand {
  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, lowercase: true })
  slug!: string;

  @Prop({ type: String, default: null })
  logoUrl!: string | null;

  @Prop({ type: [String], default: [], index: true })
  categoryIds!: string[];

  @Prop({ default: true })
  isActive!: boolean;
}
export const BrandSchema = SchemaFactory.createForClass(Brand);

export type ProductDocument = HydratedDocument<Product>;

@Schema({ timestamps: true, collection: 'catalog_products' })
export class Product {
  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ required: true, index: true })
  storeId!: string;

  @Prop({ required: true, trim: true })
  name!: string;

  @Prop({ required: true, unique: true, lowercase: true })
  slug!: string;

  @Prop({ required: true, index: true })
  sku!: string;

  @Prop({ type: String, default: null })
  barcode!: string | null;

  @Prop({ required: true })
  description!: string;

  @Prop({ default: '' })
  shortDescription!: string;

  @Prop({ required: true, index: true })
  categoryId!: string;

  @Prop({ type: String, default: null, index: true })
  subcategoryId!: string | null;

  @Prop({ type: String, default: null, index: true })
  brandId!: string | null;

  @Prop({ type: Object, default: {} })
  specifications!: Record<string, string>;

  @Prop({ type: [String], default: [], index: true })
  tags!: string[];

  @Prop({ required: true })
  mainImageUrl!: string;

  @Prop({ type: [String], default: [] })
  galleryImageUrls!: string[];

  @Prop({ type: String, default: null })
  videoUrl!: string | null;

  @Prop({ required: true, min: 0 })
  basePrice!: number;

  @Prop({ type: Number, default: null, min: 0 })
  discountPrice!: number | null;

  @Prop({ default: 'STANDARD_VAT', enum: ['EXEMPT', 'STANDARD_VAT', 'ZERO_RATED'] })
  taxClassification!: string;

  @Prop({ default: 1, min: 1 })
  minPurchaseQty!: number;

  @Prop({ default: 20, min: 1 })
  maxPurchaseQty!: number;

  @Prop({ default: true, index: true })
  isPublished!: boolean;

  @Prop({ default: true })
  vendorActive!: boolean;

  @Prop({
    default: 'PENDING',
    enum: ['PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED'],
    index: true,
  })
  approvalStatus!: 'PENDING' | 'APPROVED' | 'REJECTED' | 'SUSPENDED';

  @Prop({ type: String, default: null })
  moderationReason!: string | null;

  @Prop({ default: false, index: true })
  isFeatured!: boolean;

  @Prop({ default: 0 })
  ratingAvg!: number;

  @Prop({ default: 0 })
  salesCount!: number;

  @Prop({ type: String, default: null })
  seoTitle!: string | null;

  @Prop({ type: String, default: null })
  seoDescription!: string | null;
}
export const ProductSchema = SchemaFactory.createForClass(Product);
ProductSchema.index({ name: 'text', description: 'text', tags: 'text', sku: 'text' });
ProductSchema.index({ vendorId: 1, approvalStatus: 1, isPublished: 1 });

export type ProductVariantDocument = HydratedDocument<ProductVariant>;

@Schema({ timestamps: true, collection: 'catalog_product_variants' })
export class ProductVariant {
  @Prop({ required: true, index: true })
  productId!: string;

  @Prop({ required: true, index: true })
  vendorId!: string;

  @Prop({ required: true, index: true })
  storeId!: string;

  @Prop({ required: true, unique: true })
  sku!: string;

  @Prop({ required: true })
  variantName!: string;

  // Dynamic configurable attributes (e.g. { size: 'M', color: 'Red' } or { storage: '256GB', ram: '8GB' })
  @Prop({ type: Object, required: true, default: {} })
  attributes!: Record<string, string>;

  @Prop({ required: true, min: 0 })
  originalPrice!: number;

  @Prop({ required: true, min: 0 })
  sellingPrice!: number;

  @Prop({ type: Number, default: null, min: 0 })
  discountPrice!: number | null;

  @Prop({ type: [String], default: [] })
  images!: string[];

  @Prop({ type: String, default: null })
  barcode!: string | null;

  @Prop({ type: Number, default: 0 })
  weightGrams!: number;

  @Prop({ type: Object, default: {} })
  dimensionsCm!: Record<string, number>;

  @Prop({ default: true })
  isAvailable!: boolean;

  @Prop({ default: 'ACTIVE', enum: ['ACTIVE', 'INACTIVE'] })
  status!: 'ACTIVE' | 'INACTIVE';
}
export const ProductVariantSchema = SchemaFactory.createForClass(ProductVariant);
ProductVariantSchema.index({ productId: 1, status: 1 });
