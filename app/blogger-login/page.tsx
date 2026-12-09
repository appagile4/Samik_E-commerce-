import { ManagedStaffLoginPage } from '@/components/auth/ManagedStaffLoginPage';

export default function BloggerLoginPage() {
  return (
    <ManagedStaffLoginPage
      portal="BLOGGER"
      title="Shopixo Editorial & Blogger Portal"
      subtitle="Authorized writers, senior bloggers, content editors, and blog managers only."
      loginEndpoint="/auth/blogger/login"
      destinationPath="/blogger/dashboard"
      badgeText="Editorial Studio"
      identifierLabel="Email, Username, or Blogger ID"
      identifierPlaceholder="writer@shopixo.com or BLG-XXXXXX"
    />
  );
}
