import { ManagedStaffLoginPage } from '@/components/auth/ManagedStaffLoginPage';

export default function SellerSupportLoginPage() {
  return (
    <ManagedStaffLoginPage
      portal="SELLER_SUPPORT"
      title="Seller Support Portal"
      subtitle="Dedicated portal for Seller Support personnel resolving seller KYC, catalog, settlements & payouts."
      loginEndpoint="/auth/support/seller/login"
      destinationPath="/support-portal/seller"
      badgeText="Seller Support"
      identifierLabel="Seller Support Email or Employee ID"
      identifierPlaceholder="seller.support@shopixo.com or EMP-XXXXXX"
    />
  );
}
