import { expect, it } from 'vitest';
import { sanitizePageview } from '../src/components/SiteAnalytics';

it.each([
  ['/', '/'],
  ['/events/workshop?source=link', '/events/workshop'],
  ['/commitments/private-id?token=secret', '/commitments/[id]'],
  ['/organiser/staff?token=secret', '/organiser/staff'],
  ['/organiser/login?ticket=private-id', '/organiser/login'],
  ['/pair#secret', '/pair'],
])('keeps private data out of the pageview for %s', (path, expected) => {
  const origin = 'https://www.hasp.lol';
  expect(sanitizePageview({ type: 'pageview', url: origin + path })).toEqual({
    type: 'pageview', url: origin + expected,
  });
});
