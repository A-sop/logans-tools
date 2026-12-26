import { SignIn } from '@clerk/nextjs';
import { headers } from 'next/headers';

import { isDabosHost } from '@/lib/dabos/host';

export default async function SignInPage() {
  const headerStore = await headers();
  const host = headerStore.get('x-forwarded-host') ?? headerStore.get('host');
  const fallbackRedirectUrl = isDabosHost(host) ? '/' : undefined;

  return (
    <div className="bg-background flex min-h-screen flex-col items-center justify-center px-4 py-10">
      <div className="mb-6 max-w-sm text-center">
        <h1 className="text-2xl font-bold tracking-tight">DABOS</h1>
        <p className="text-muted-foreground mt-2 text-sm">
          Sign in with your allowlisted Google account to open the organizing board.
        </p>
      </div>
      <SignIn routing="path" path="/sign-in" fallbackRedirectUrl={fallbackRedirectUrl} />
    </div>
  );
}
