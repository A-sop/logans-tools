import { NextResponse } from 'next/server';

import { requireDabosAuth } from '@/lib/dabos/clerk-auth';
import { resolveDebtDashboard } from '@/lib/dabos-ops/debt/debt-resolve';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const revalidate = 0;

export async function GET() {
  const authResult = await requireDabosAuth();
  if ('error' in authResult) return authResult.error;

  const debt = await resolveDebtDashboard();
  if (!debt) {
    return NextResponse.json({ error: 'No debt picture available' }, { status: 404 });
  }

  return NextResponse.json({
    picture: debt.picture,
    summary: debt.summary,
    source: debt.source,
  });
}
