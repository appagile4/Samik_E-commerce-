import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { isValidObjectId, type Model } from 'mongoose';
import { PaginationQueryDto, resolveDeliveryAddressDefaults } from '@app/common';
import { CreateAddressDto, UpsertProfileDto } from './dto/user.dto';
import {
  CustomerAddress,
  CustomerAddressDocument,
  CustomerProfile,
  CustomerProfileDocument,
} from './schemas/user.schemas';

@Injectable()
export class UserService {
  constructor(
    @InjectModel(CustomerProfile.name)
    private readonly profileModel: Model<CustomerProfileDocument>,
    @InjectModel(CustomerAddress.name)
    private readonly addressModel: Model<CustomerAddressDocument>,
  ) {}

  async getOrCreateProfile(userId: string, email: string) {
    const existing = await this.profileModel.findOne({ userId }).lean();
    if (existing) return existing;
    const create = () =>
      this.profileModel
        .findOneAndUpdate(
          { userId },
          { $setOnInsert: { email: email.toLowerCase(), fullName: email.split('@')[0] } },
          { upsert: true, new: true, setDefaultsOnInsert: true },
        )
        .lean();
    // Two first requests at once can still collide on the unique user id; the second then finds it
    return create().catch((err: { code?: number }) => {
      if (err.code === 11000) return create();
      throw err;
    });
  }

  async updateProfile(userId: string, email: string, dto: UpsertProfileDto) {
    return this.profileModel.findOneAndUpdate(
      { userId },
      { $set: { ...dto, email: email.toLowerCase() } },
      { upsert: true, new: true },
    );
  }

  async requestAccountDeletion(userId: string) {
    const updated = await this.profileModel.findOneAndUpdate(
      { userId },
      { $set: { deletionRequested: true, deletionRequestedAt: new Date() } },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Customer profile not found');
    return updated;
  }

  /**
   * Anonymizes customer profile PII and removes saved delivery addresses upon completed account deletion.
   */
  async markCustomerDeletedInternal(userId: string) {
    const now = new Date();
    const profileRes = await this.profileModel.findOneAndUpdate(
      { userId },
      {
        $set: {
          email: `deleted+${userId}@deleted.samik.local`,
          fullName: 'Deleted Customer',
          phone: null,
          avatarUrl: null,
          deletionRequested: true,
          deletionRequestedAt: now,
          deletedAt: now,
        },
      },
      { new: true },
    );
    const addrRes = await this.addressModel.deleteMany({ userId });
    return {
      cleaned: true,
      profileUpdated: Boolean(profileRes),
      addressesDeleted: addrRes.deletedCount ?? 0,
    };
  }

  async listAddresses(userId: string) {
    return this.addressModel.find({ userId }).sort({ isDefault: -1, createdAt: -1 }).lean();
  }

  async addAddress(userId: string, dto: CreateAddressDto) {
    if (dto.isDefault) {
      await this.addressModel.updateMany({ userId }, { $set: { isDefault: false } });
    }
    const existingCount = await this.addressModel.countDocuments({ userId });
    const resolved = resolveDeliveryAddressDefaults(dto);
    return this.addressModel.create({
      userId,
      ...dto,
      province: resolved.province,
      district: resolved.district,
      municipality: resolved.municipality,
      wardNumber: resolved.wardNumber,
      pinCode: resolved.pinCode,
      houseNumber: resolved.houseNumber,
      landmark: resolved.landmark,
      latitude: resolved.latitude,
      longitude: resolved.longitude,
      label: resolved.label,
      deliveryInstructions: resolved.deliveryInstructions,
      isDefault: dto.isDefault ?? existingCount === 0,
    });
  }

  async updateAddress(userId: string, addressId: string, dto: Partial<CreateAddressDto>) {
    if (!isValidObjectId(addressId)) throw new NotFoundException('Address not found');
    const patch: Record<string, unknown> = { ...dto };
    if (dto.label || dto.addressType) {
      patch.label = resolveDeliveryAddressDefaults({
        label: dto.label,
        addressType: dto.addressType,
      }).label;
    }
    if (typeof dto.pinCode === 'string') {
      patch.pinCode = dto.pinCode.trim() || null;
    }
    const updated = await this.addressModel.findOneAndUpdate(
      { _id: addressId, userId },
      { $set: patch },
      { new: true },
    );
    if (!updated) throw new NotFoundException('Address not found');
    // Only now, so a failed update never leaves the customer without a default address
    if (dto.isDefault) {
      await this.addressModel.updateMany(
        { userId, _id: { $ne: updated._id } },
        { $set: { isDefault: false } },
      );
    }
    return updated;
  }

  async deleteAddress(userId: string, addressId: string) {
    if (!isValidObjectId(addressId)) throw new NotFoundException('Address not found');
    const deleted = await this.addressModel.findOneAndDelete({ _id: addressId, userId });
    if (!deleted) throw new NotFoundException('Address not found');
    return { deleted: true, addressId };
  }

  async listCustomersAdmin(query: PaginationQueryDto & { search?: string }) {
    const filter: Record<string, unknown> = {};
    if (query.search) {
      const escaped = query.search.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      filter.$or = [
        { fullName: { $regex: escaped, $options: 'i' } },
        { email: { $regex: escaped, $options: 'i' } },
        { phone: { $regex: escaped, $options: 'i' } },
      ];
    }
    const skip = (query.page - 1) * query.limit;
    const [items, total] = await Promise.all([
      this.profileModel.find(filter).sort({ createdAt: -1 }).skip(skip).limit(query.limit).lean(),
      this.profileModel.countDocuments(filter),
    ]);
    return {
      items,
      meta: {
        page: query.page,
        limit: query.limit,
        total,
        totalPages: Math.ceil(total / query.limit) || 1,
      },
    };
  }
}
