import { redirect } from 'next/navigation';

export default function BloggerIndexRedirectPage() {
  redirect('/blogger/dashboard');
}
