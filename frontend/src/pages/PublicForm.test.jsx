import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import { PublicForm } from './PublicForm';
import * as api from '../mock/api';

jest.mock('../lib/donationNavigation', () => ({ ...jest.requireActual('../lib/donationNavigation'), redirectToNspk: jest.fn() }));
const mockNavigate = jest.fn();
jest.mock('react-router-dom', () => ({ useParams: () => ({ id: '1' }), useNavigate: () => mockNavigate }));
jest.mock('../mock/api', () => ({ getPublicForm: jest.fn(), createFormUploadSession: jest.fn(),
  downloadAgreement: jest.fn(), agreementDocumentUrl: (id) => '/api/v1/events/' + id + '/agreement.pdf',
  uploadAnswerFile: jest.fn(), removeAnswerFile: jest.fn(), submitParticipant: jest.fn() }));
const policy = { allowed_extensions: ['pdf'], max_files: 2, max_file_bytes: 100, max_total_bytes: 200 };
const fields = [
  { id: 1, type: 'email', title: 'Email', required: true },
  { id: 2, type: 'file', title: 'Заявление', required: true, file_limits: policy },
  { id: 3, type: 'file', title: 'Дополнение', required: false, file_limits: policy },
];
let root, container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.resetAllMocks();
  api.getPublicForm.mockResolvedValue({ event: { name: 'Event', registration_open: true, public_upload_enabled: true }, fields });
  api.createFormUploadSession.mockResolvedValue({ token: 'secret' });
  api.submitParticipant.mockResolvedValue({});
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
const mount = () => act(async () => root.render(<PublicForm />));
const button = () => container.querySelector('[type=submit]');
const submit = () => act(async () => Simulate.submit(container.querySelector('form')));
const choose = (index, name) => act(async () => Simulate.change(container.querySelectorAll('[type=file]')[index],
  { target: { files: [new File(['pdf'], name)], value: '' } }));
const email = (value) => act(async () => Simulate.change(container.querySelector('[type=email]'), { target: { value } }));

test('shared session, pending uploads and text validation preserve the complete file submission', async () => {
  await mount();
  await email('invalid');
  expect(button().disabled).toBe(true); // required file is still missing
  let resolveUpload;
  api.uploadAnswerFile.mockImplementationOnce(() => new Promise((resolve) => { resolveUpload = resolve; }));
  await choose(0, 'answer.pdf');
  await submit();
  expect(api.submitParticipant).not.toHaveBeenCalled();
  await act(async () => resolveUpload({ file_id: 'one', name: 'answer.pdf', size: 3 }));
  expect(button().disabled).toBe(false);
  api.uploadAnswerFile.mockResolvedValueOnce({ file_id: 'two', name: 'extra.pdf', size: 3 });
  await choose(1, 'extra.pdf');
  expect(api.createFormUploadSession).toHaveBeenCalledTimes(1);
  api.submitParticipant.mockRejectedValueOnce({ message_ru: 'Некорректный email.' });
  await submit();
  expect(container.textContent).toContain('Некорректный email.');
  expect(container.textContent).toContain('answer.pdf');
  expect(container.textContent).toContain('extra.pdf');
  await email('participant@example.com');
  let resolveSubmit;
  api.submitParticipant.mockImplementationOnce(() => new Promise((resolve) => { resolveSubmit = resolve; }));
  await submit();
  expect(button().disabled).toBe(true);
  expect([...container.querySelectorAll('[type=file]')].every((input) => input.disabled)).toBe(true);
  await submit();
  expect(api.submitParticipant).toHaveBeenCalledTimes(2);
  expect(api.submitParticipant.mock.calls[0][5]).toBe(api.submitParticipant.mock.calls[1][5]);
  expect(api.submitParticipant).toHaveBeenLastCalledWith('1', expect.objectContaining({
    1: 'participant@example.com', 2: [expect.objectContaining({ file_id: 'one' })], 3: [expect.objectContaining({ file_id: 'two' })],
  }), fields, {}, 'secret', expect.any(String));
  await act(async () => resolveSubmit({}));
  expect(mockNavigate).toHaveBeenCalledWith('/form/1/success');
});

test('legacy form without files submits without an upload session', async () => {
  api.getPublicForm.mockResolvedValue({ event: { name: 'Event', registration_open: true }, fields: [fields[0]] });
  await mount(); await email('participant@example.com'); await submit();
  expect(api.createFormUploadSession).not.toHaveBeenCalled();
  expect(api.submitParticipant).toHaveBeenCalledWith('1', { 1: 'participant@example.com' }, [fields[0]], {}, undefined, expect.any(String));
});

test('agreement starts unchecked and must be explicitly confirmed before submission', async () => {
  const agreement = { id: 4, type: 'agreement', title: 'Согласие', required: true,
    description: 'Выражаю согласие на обработку персональных данных', options: ['Подтверждаю'] };
  const formFields = [fields[0], agreement];
  api.getPublicForm.mockResolvedValue({ event: { name: 'Event', registration_open: true }, fields: formFields });
  await mount();
  await email('participant@example.com');
  const checkbox = container.querySelector('[type=checkbox]');
  expect(checkbox.checked).toBe(false);
  expect(button().disabled).toBe(true);
  const download = [...container.querySelectorAll('button')].find((button) => button.textContent.endsWith('.pdf'));
  await act(async () => Simulate.click(download));
  expect(api.downloadAgreement).toHaveBeenCalledWith('1', { publicView: true });
  expect(mockNavigate).not.toHaveBeenCalled();
  expect(container.querySelector('[type=email]').value).toBe('participant@example.com');
  await submit();
  expect(api.submitParticipant).not.toHaveBeenCalled();
  await act(async () => Simulate.change(checkbox, { target: { checked: true } }));
  expect(button().disabled).toBe(false);
  await act(async () => Simulate.change(checkbox, { target: { checked: false } }));
  expect(button().disabled).toBe(true);
  await act(async () => Simulate.change(checkbox, { target: { checked: true } }));
  await submit();
  expect(api.submitParticipant).toHaveBeenCalledWith('1',
    { 1: 'participant@example.com', 4: 'Подтверждаю' }, formFields, {}, undefined, expect.any(String));
});

test('positive donation response opens internal donation page even when NSPK URL is ready', async () => {
  api.getPublicForm.mockResolvedValue({ event: { name: 'Event', registration_open: true }, fields: [fields[0]] });
  api.submitParticipant.mockResolvedValue({ payment_url: 'https://qr.nspk.ru/QR123', donation_url: '/donation-link/registration-id' });
  await mount(); await email('participant@example.com'); await submit();
  expect(require('../lib/donationNavigation').redirectToNspk).not.toHaveBeenCalled();
  expect(mockNavigate).toHaveBeenCalledWith('/donation-link/registration-id');
});

test('saved registration with unavailable bank navigates to the personal recovery link', async () => {
  api.getPublicForm.mockResolvedValue({ event: { name: 'Event', registration_open: true }, fields: [fields[0]] });
  api.submitParticipant.mockResolvedValue({ status: 'creation_unknown', donation_url: '/donation-link/registration-id' });
  await mount(); await email('participant@example.com'); await submit();
  expect(mockNavigate).toHaveBeenCalledWith('/donation-link/registration-id');
});
