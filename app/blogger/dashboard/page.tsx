'use client';

import { RoleRouteGuard } from '@/components/auth/RoleRouteGuard';
import { BloggerWorkspaceView } from '@/components/blogger/BloggerWorkspaceView';

export default function BloggerDashboardPage() {
  return (
    <RoleRouteGuard
      portal="BLOGGER"
      portalLabel="Shopixo Blogger Studio"
      redirectOnMismatch
      loginHref="/blogger-login"
    >
      <BloggerWorkspaceView />
    </RoleRouteGuard>
  );
}
