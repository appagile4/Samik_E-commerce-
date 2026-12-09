import { ManagedStaffLoginPage } from '@/components/auth/ManagedStaffLoginPage';

export default function DeliverySupportLoginPage() {
  return (
    <ManagedStaffLoginPage
      portal="DELIVERY_SUPPORT"
      title="Delivery Partner Support Portal"
      subtitle="Dedicated portal for Delivery Partner Support staff handling rider KYC, assignments, payouts & disputes."
      loginEndpoint="/auth/support/delivery/login"
      destinationPath="/support-portal/delivery"
      badgeText="Delivery Support"
      identifierLabel="Delivery Support Email or Employee ID"
      identifierPlaceholder="rider.support@shopixo.com or EMP-XXXXXX"
    />
  );
}
