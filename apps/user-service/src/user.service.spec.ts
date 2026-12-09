import { UserService } from './user.service';

describe('UserService (Nepal Addresses)', () => {
  it('clears previous default flag when creating a new default Nepal address', async () => {
    const profileModel = {};
    const addressModel = {
      updateMany: jest.fn().mockResolvedValue({ acknowledged: true }),
      countDocuments: jest.fn().mockResolvedValue(1),
      create: jest.fn().mockImplementation((doc: Record<string, unknown>) => doc),
    };

    const service = new UserService(profileModel as never, addressModel as never);

    const created = await service.addAddress('cust-1', {
      fullName: 'Aarav Shrestha',
      phone: '+9779801234567',
      province: 'Bagmati',
      district: 'Kathmandu',
      municipality: 'Kathmandu Metropolitan City',
      wardNumber: 10,
      street: 'New Baneshwor',
      latitude: 27.6915,
      longitude: 85.342,
      isDefault: true,
    });

    expect(addressModel.updateMany).toHaveBeenCalledWith(
      { userId: 'cust-1' },
      { $set: { isDefault: false } },
    );
    expect(created.isDefault).toBe(true);
  });
});
