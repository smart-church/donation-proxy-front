import { isPhone, nspkUrl } from './donationNavigation';

const originalAgent = Object.getOwnPropertyDescriptor(navigator, 'userAgent');
const originalData = Object.getOwnPropertyDescriptor(navigator, 'userAgentData');
afterEach(() => {
  if (originalAgent) Object.defineProperty(navigator, 'userAgent', originalAgent);
  else delete navigator.userAgent;
  if (originalData) Object.defineProperty(navigator, 'userAgentData', originalData);
  else delete navigator.userAgentData;
});

test.each([
  ['Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X)', true],
  ['Mozilla/5.0 (Linux; Android 14) AppleWebKit/537.36 Mobile Safari/537.36', true],
  ['Mozilla/5.0 (Windows NT 10.0; Win64; x64)', false],
  ['Mozilla/5.0 (Macintosh; Intel Mac OS X 14_0)', false],
])('detects phone from user agent: %s', (userAgent, expected) => {
  Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: undefined });
  Object.defineProperty(navigator, 'userAgent', { configurable: true, value: userAgent });
  expect(isPhone()).toBe(expected);
});

test('prefers explicit browser mobile flag', () => {
  Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { mobile: true } });
  expect(isPhone()).toBe(true);
  Object.defineProperty(navigator, 'userAgentData', { configurable: true, value: { mobile: false } });
  expect(isPhone()).toBe(false);
});

test('preserves full NSPK payload including payment parameters', () => {
  const url = 'https://qr.nspk.ru/QR123?type=02&bank=100000000001&sum=1000&cur=RUB&crc=1234';
  expect(nspkUrl(url)).toBe(url);
});

test.each(['http://qr.nspk.ru/QR', 'https://qr.nspk.ru.evil.example/QR', 'https://qr.nspk.ru@evil.example/QR', 'https://user@qr.nspk.ru/QR', 'https://qr.nspk.ru:8443/QR', 'javascript:alert(1)'])('rejects unsafe payment URL %s', (url) => {
  expect(() => nspkUrl(url)).toThrow();
});
