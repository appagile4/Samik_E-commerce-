import { ManagedStaffLoginPage } from '@/components/auth/ManagedStaffLoginPage';

export default function CustomerSupportLoginPage() {
  return (
    <ManagedStaffLoginPage
      portal="CUSTOMER_SUPPORT"
      title="Customer Support Portal"
      subtitle="Restricted to Customer Support staff handling buyer orders, refunds, returns & delivery issues."
      loginEndpoint="/auth/support/customer/login"
      destinationPath="/support-portal/customer"
      badgeText="Customer Care"
      identifierLabel="Support Email or Employee ID"
      identifierPlaceholder="care.agent@shopixo.com or EMP-XXXXXX"
    />
  );
}
