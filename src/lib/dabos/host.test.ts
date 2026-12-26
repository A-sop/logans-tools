import { describe, expect, it } from 'vitest';

import {
  DABOS_READ_PATH,
  dabosHostInternalPath,
  dabosSubdomainPath,
  isDabosAppPath,
  isDabosHost,
  isLogansToolsApexHost,
} from '@/lib/dabos/host';

describe('dabos host helpers', () => {
  it('detects dabos subdomain hosts', () => {
    expect(isDabosHost('dabos.logans.tools')).toBe(true);
    expect(isDabosHost('dabos.logans.tools:443')).toBe(true);
    expect(isDabosHost('dabos.loganwilliams.com')).toBe(true);
    expect(isDabosHost('dabos.loganwilliams.com:443')).toBe(true);
    expect(isDabosHost('logans.tools')).toBe(false);
    expect(isDabosHost('www.loganwilliams.com')).toBe(false);
  });

  it('maps dabos app paths to subdomain paths', () => {
    expect(dabosSubdomainPath('/dabos')).toBe('/');
    expect(dabosSubdomainPath('/dabos/divisions/Div1')).toBe('/divisions/Div1');
    expect(dabosSubdomainPath('/dabos/read')).toBe('/read');
  });

  it('lands dabos host root and /dabos on the charcoal daily read', () => {
    expect(dabosHostInternalPath('/')).toBe(DABOS_READ_PATH);
    expect(dabosHostInternalPath('/dabos')).toBe(DABOS_READ_PATH);
    expect(dabosHostInternalPath('/read')).toBe('/dabos/read');
    expect(dabosHostInternalPath('/open')).toBe('/dabos/open');
    expect(dabosHostInternalPath('/dabos/open')).toBe('/dabos/open');
    expect(dabosHostInternalPath('/dabos/read')).toBe('/dabos/read');
  });

  it('recognizes dabos routes and apex host', () => {
    expect(isDabosAppPath('/dabos')).toBe(true);
    expect(isDabosAppPath('/dabos/tasks/abc')).toBe(true);
    expect(isDabosAppPath('/')).toBe(false);
    expect(isLogansToolsApexHost('logans.tools')).toBe(true);
    expect(isLogansToolsApexHost('dabos.logans.tools')).toBe(false);
    expect(isLogansToolsApexHost('dabos.loganwilliams.com')).toBe(false);
  });
});
