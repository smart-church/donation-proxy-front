import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import Donation from './Donation';
import * as api from '../mock/api';
import { isPhone, redirectToNspk } from '../lib/donationNavigation';
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useParams: () => ({ regId: 'registration-id' }), useNavigate: () => mockNavigate }));
jest.mock('../mock/api', () => ({ getDonation: jest.fn() }));
jest.mock('../lib/donationNavigation', () => ({ ...jest.requireActual('../lib/donationNavigation'), isPhone: jest.fn(), redirectToNspk: jest.fn() }));
const pending = { status: 'pending', payment_url: 'https://qr.nspk.ru/QR123', qr_image_url: '/api/v1/public/donations/registration-id/qr.svg' };
let root, container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.resetAllMocks(); jest.useFakeTimers();
  isPhone.mockReturnValue(false);
  container = document.createElement('div'); root = createRoot(container);
});
afterEach(() => { if (root) act(() => root.unmount()); jest.useRealTimers(); });
const mount = (resultOnly = false) => act(async () => root.render(<Donation resultOnly={resultOnly} />));
const tick = () => act(async () => jest.advanceTimersByTime(5000));

test('desktop shows QR and polls only database results every five seconds until paid', async () => {
  api.getDonation.mockResolvedValue(pending);
  await mount();
  expect(container.querySelector('img[alt="QR-код для пожертвования через СБП"]').getAttribute('src')).toBe(pending.qr_image_url);
  expect(redirectToNspk).not.toHaveBeenCalled();
  expect(container.querySelectorAll('h1')).toHaveLength(1);
  expect(container.querySelector('h1').textContent).toBe('Пожертвование');
  expect(container.textContent).not.toContain('Поступление пожертвования пока не подтверждено.');
  expect(container.querySelector('button')).toBeNull();
  expect(api.getDonation).toHaveBeenCalledWith('registration-id', false);
  await act(async () => jest.advanceTimersByTime(4999));
  expect(api.getDonation).toHaveBeenCalledTimes(1);
  await act(async () => jest.advanceTimersByTime(1));
  expect(api.getDonation).toHaveBeenLastCalledWith('registration-id', true);
  // Polling continues beyond the former ten-request limit.
  for (let i = 0; i < 12; i += 1) await tick();
  expect(api.getDonation.mock.calls.slice(1).every((call) => call[1] === true)).toBe(true);
  api.getDonation.mockResolvedValue({ status: 'paid', success_url: '/form/1/success' });
  await tick();
  expect(mockNavigate).toHaveBeenCalledWith('/form/1/success', { replace: true });
  const calls = api.getDonation.mock.calls.length;
  await tick();
  expect(api.getDonation).toHaveBeenCalledTimes(calls);
});

test('waiting page always uses a white shell even when the app theme is dark', async () => {
  document.documentElement.setAttribute('data-theme', 'dark');
  api.getDonation.mockResolvedValue(pending);
  await mount();
  expect(container.firstElementChild.classList.contains('public-white')).toBe(true);
  expect(container.querySelector('.grain')).toBeNull();
  document.documentElement.removeAttribute('data-theme');
});

test('phone opens NSPK without an additional click and stops polling', async () => {
  isPhone.mockReturnValue(true);
  api.getDonation.mockResolvedValue(pending);
  await mount();
  expect(redirectToNspk).toHaveBeenCalledWith(pending.payment_url);
  await tick();
  expect(api.getDonation).toHaveBeenCalledTimes(1);
});

test('received donation redirects to success without opening NSPK', async () => {
  api.getDonation.mockResolvedValue({ status: 'paid', success_url: '/form/1/success' });
  await mount();
  expect(mockNavigate).toHaveBeenCalledWith('/form/1/success', { replace: true });
  expect(redirectToNspk).not.toHaveBeenCalled();
});

test('unknown creation result polls database without repeating checkout or showing QR', async () => {
  api.getDonation.mockResolvedValue({ status: 'creation_unknown' });
  await mount(); await tick();
  expect(api.getDonation).toHaveBeenLastCalledWith('registration-id', true);
  expect(api.getDonation.mock.calls.filter((call) => !call[1])).toHaveLength(1);
  expect(container.textContent).toContain('Сейчас не можем завершить Вашу регистрацию.');
  expect(container.querySelector('a').href).toBe('http://localhost/donation-link/registration-id');
  expect(container.querySelector('img[alt="QR-код для пожертвования через СБП"]')).toBeNull();
  expect(redirectToNspk).not.toHaveBeenCalled();
});

test('return from bank only reads database even on phone with a saved payment URL', async () => {
  isPhone.mockReturnValue(true);
  api.getDonation.mockResolvedValue(pending);
  await mount(true); await tick();
  expect(api.getDonation.mock.calls.every((call) => call[1] === true)).toBe(true);
  expect(container.querySelector('img[alt="QR-код для пожертвования через СБП"]')).toBeNull();
  expect(redirectToNspk).not.toHaveBeenCalled();
});

test('missing server credentials show a saved link instead of a retry button', async () => {
  api.getDonation.mockResolvedValue({ status: 'pending', code: 'VTB_NOT_CONFIGURED' });
  await mount();
  expect(container.textContent).toContain('пока не настроена');
  expect(container.querySelector('button')).toBeNull();
  expect(container.textContent).toContain('Сохраните ссылку для завершения регистрации.');
  expect(container.querySelector('a').href).toBe('http://localhost/donation-link/registration-id');
  expect(api.getDonation).toHaveBeenCalledTimes(1);
});

test('initial network failure shows the recovery link and retries only status', async () => {
  api.getDonation.mockRejectedValueOnce(new Error('Offline')).mockResolvedValue(pending);
  await mount();
  expect(container.querySelector('[role=alert]').textContent).toContain('Сейчас не можем завершить Вашу регистрацию.');
  expect(container.querySelector('a').href).toBe('http://localhost/donation-link/registration-id');
  expect(container.textContent).not.toContain('Не удалось проверить поступление.');
  await tick();
  expect(api.getDonation).toHaveBeenLastCalledWith('registration-id', true);
  expect(container.querySelector('[role=alert]')).toBeNull();
});

test('polls do not overlap and stop after unmount', async () => {
  let resolve;
  api.getDonation.mockResolvedValueOnce(pending).mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  await mount(); await tick(); await tick();
  expect(api.getDonation).toHaveBeenCalledTimes(2);
  act(() => root.unmount()); root = null;
  await act(async () => resolve(pending)); await tick();
  expect(api.getDonation).toHaveBeenCalledTimes(2);
});

test('expired QR disappears and offers the personal link without creating another QR', async () => {
  api.getDonation.mockResolvedValueOnce(pending).mockResolvedValue({ status: 'pending', code: 'QR_EXPIRED' });
  await mount(); await tick();
  expect(container.querySelector('img[alt="QR-код для пожертвования через СБП"]')).toBeNull();
  expect(container.textContent).toContain('Срок действия QR-кода истёк');
  expect(container.querySelector('button')).toBeNull();
  expect(container.querySelector('a').href).toBe('http://localhost/donation-link/registration-id');
  expect(api.getDonation).toHaveBeenLastCalledWith('registration-id', true);
});
