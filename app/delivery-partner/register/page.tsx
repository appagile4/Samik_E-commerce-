'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Bike, Lock, Mail, Phone, User } from 'lucide-react';
import { useAppContext } from '@/components/providers/AppProviders';
import { Button } from '@/components/ui/Button';
import { Card, CardBody, CardHeader } from '@/components/ui/Card';
import { Input } from '@/components/ui/Input';
import { apiRequest, ApiClientError } from '@/lib/api-client';
import type { AuthUser } from '@/lib/types';

export default function DeliveryPartnerRegisterPage() {
  const router = useRouter();
  const { setSession } = useAppContext();

  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('+97798');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [errMsg, setErrMsg] = useState<string | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!/^(?=.*[a-z])(?=.*[A-Z])(?=.*\d)(?=.*[^A-Za-z0-9]).{8,64}$/.test(password)) {
      setErrMsg(
        'Password must be 8–64 characters and include uppercase, lowercase, a number, and a special character.',
      );
      return;
    }
    setBusy(true);
    setErrMsg(null);
    try {
      const res = await apiRequest<{
        accessToken: string;
        refreshToken: string;
        user: AuthUser;
      }>('/auth/delivery-partner/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ fullName, email, phone, password }),
      });
      setSession(res.accessToken, res.refreshToken, res.user);
      router.push('/delivery/onboarding');
    } catch (err) {
      setErrMsg(err instanceof ApiClientError ? err.message : 'Unable to create delivery partner account');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex items-center justify-center px-4 py-12">
      <div className="w-full max-w-md space-y-4">
        <div className="text-center space-y-1">
          <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-xl bg-[#0049C9] text-white">
            <Bike className="h-6 w-6" />
          </div>
          <h1 className="text-2xl font-extrabold text-[#0F172A]">Delivery Partner Registration</h1>
          <p className="text-xs text-[var(--ink-secondary)]">
            Create your rider account to start the 7-step KYC onboarding wizard
          </p>
        </div>

        <Card>
          <CardHeader title="Step 0: Account Creation" />
          <CardBody>
            <form onSubmit={handleSubmit} className="space-y-4">
              {errMsg && (
                <div className="rounded-md border border-red-200 bg-red-50 p-3 text-xs text-red-700 font-medium">
                  {errMsg}
                </div>
              )}

              <div className="relative">
                <Input
                  label="Full Name"
                  placeholder="Bikash Tamang"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  required
                />
                <User className="hidden" />
              </div>

              <Input
                label="Email Address"
                type="email"
                placeholder="rider@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />

              <Input
                label="Mobile Number (+977)"
                placeholder="+9779841000001"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                required
              />

              <Input
                label="Password"
                type="password"
                minLength={8}
                maxLength={64}
                enablePasswordToggle
                placeholder="8–64 characters"
                hint="Use uppercase, lowercase, a number and a special character."
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />

              <Button type="submit" fullWidth size="lg" loading={busy}>
                <Lock className="h-4 w-4" /> Create Account &amp; Continue to KYC
              </Button>
            </form>

            <div className="mt-4 flex items-center justify-between text-xs text-[var(--ink-secondary)] border-t border-[var(--border-hairline)] pt-4">
              <span>Already registered as a Rider?</span>
              <Link href="/delivery/login" className="font-semibold text-[#0049C9] hover:underline flex items-center gap-1">
                <Mail className="h-3.5 w-3.5" /> Delivery Partner Login <Phone className="hidden" />
              </Link>
            </div>
          </CardBody>
        </Card>
      </div>
    </div>
  );
}
