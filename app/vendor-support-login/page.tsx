import { ManagedStaffLoginPage } from '@/components/auth/ManagedStaffLoginPage';

// Compatibility route aliased strictly to the Customer Support Department (no duplicate department)
export default function VendorSupportLoginAliasPage() {
  return (
    <ManagedStaffLoginPage
      portal="CUSTOMER_SUPPORT"
      title="Customer Support Portal"
      subtitle="Authenticated compatibility route for Customer Support personnel."
      loginEndpoint="/auth/support/vendor/login"
      destinationPath="/support-portal/customer"
      badgeText="Customer Support"
      identifierLabel="Support Email or Employee ID"
      identifierPlaceholder="care.agent@shopixo.com or EMP-XXXXXX"
    />
  );
}
