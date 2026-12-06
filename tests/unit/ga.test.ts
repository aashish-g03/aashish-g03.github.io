import { isProductionHost } from '@/lib/analytics-host';

it.each([
  ['www.aashishgupta.tech', true],
  ['aashishgupta.tech', true],
  ['aashish-g03.github.io', true],
  ['localhost', false],
  ['127.0.0.1', false],
  ['aashish-g03-github-io.onrender.com', false],
  ['evil-aashishgupta.tech.example.com', false],
])('%s → %s', (host, expected) => expect(isProductionHost(host)).toBe(expected));
