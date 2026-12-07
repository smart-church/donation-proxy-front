import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import EventSettings from './EventSettings';
import * as api from '../mock/api';
const mockNotify = jest.fn();
jest.mock('react-router-dom', () => ({ useParams: () => ({ eventId: '4' }), useNavigate: () => jest.fn() }));
jest.mock('react-quill', () => () => null);
jest.mock('../components/AppContext', () => ({ useApp: () => ({ user: { is_admin: false }, notify: mockNotify }) }));
jest.mock('../mock/api', () => ({ getEvent: jest.fn(), getForm: jest.fn(), listTemplates: jest.fn(), updateEvent: jest.fn(), listEventApiTokens: jest.fn() }));
let root, container;
beforeEach(async () => {
  global.IS_REACT_ACT_ENVIRONMENT = true; jest.useFakeTimers(); jest.clearAllMocks();
  api.getEvent.mockResolvedValue({ name: 'Event', is_approved: true, auto_mail_enabled: true, success_template_id: 1, registration_open: false, auto_mail_rule: null });
  api.getForm.mockResolvedValue({ fields: [{ id: 8, title: 'Format', type: 'radio', allow_other: true, options: ['Online', 'Offline'] }] });
  api.listEventApiTokens.mockResolvedValue([]);
  api.listTemplates.mockResolvedValue([{ id: 1, name: 'Default' }, { id: 2, name: 'Online letter' }]);
  api.updateEvent.mockImplementation(async (_id, event) => { api.getEvent.mockResolvedValue({ ...event }); });
  container = document.createElement('div'); root = createRoot(container);
  await act(async () => root.render(<EventSettings />));
});
afterEach(async () => { await act(async () => root.unmount()); jest.useRealTimers(); });
test('settings automatically save and remove rules', async () => {
  expect(container.textContent).toContain('Шаблон письма по умолчанию');
  act(() => Simulate.click(container.querySelector('[data-testid=auto-mail-rule] button')));
  for (const [label, value] of [['Вопрос правила', '8'], ['Шаблон для ответа: Online', '2'], ['Шаблон для ответа Другое (свой вариант)', '1']]) {
    act(() => Simulate.change(container.querySelector(`[aria-label="${label}"]`), { target: { value } }));
  }
  expect(api.updateEvent).not.toHaveBeenCalled();
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledWith('4', expect.objectContaining({
    success_template_id: 1, auto_mail_rule: { question_id: 8, other_template_id: 1, answers: [{ option: 'Online', template_id: 2 }, { option: 'Offline', template_id: null }] },
  }));
  expect(container.querySelector('[role=status]').textContent).toBe('Изменения сохранены');
  expect(container.querySelector('[data-testid=event-settings-save]')).toBeNull();
  act(() => Simulate.click(container.querySelector('[data-testid=auto-mail-rule] button')));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({ auto_mail_rule: null }));
});

test('schedule dates save as ISO instants and can be cleared', async () => {
  const start = container.querySelector('[data-testid=event-registration_starts_at]');
  const end = container.querySelector('[data-testid=event-registration_ends_at]');
  act(() => Simulate.change(start, { target: { value: '10/10/2030 12:00' } }));
  act(() => Simulate.change(end, { target: { value: '10/10/2030 15:00' } }));
  expect(container.querySelector('[data-testid=event-reg-open]').disabled).toBe(false);
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({
    registration_starts_at: new Date('2030-10-10T12:00').toISOString(),
    registration_ends_at: new Date('2030-10-10T15:00').toISOString(),
  }));
  act(() => Simulate.change(start, { target: { value: '' } }));
  act(() => Simulate.change(end, { target: { value: '' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({ registration_starts_at: null, registration_ends_at: null }));
});

test('end must be later than start', async () => {
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_starts_at]'), { target: { value: '10/10/2030 12:00' } }));
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_ends_at]'), { target: { value: '10/10/2030 12:00' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Окончание регистрации должно быть позже начала.');
});

test('clock updates scheduled registration button', async () => {
  jest.setSystemTime(new Date('2030-10-10T11:59:59'));
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_starts_at]'), { target: { value: '10/10/2030 12:00' } }));
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_ends_at]'), { target: { value: '10/10/2030 12:01' } }));
  await act(async () => jest.advanceTimersByTime(1000));
  expect(container.querySelector('[data-testid=event-reg-open]').textContent).toBe('Закрыть регистрацию');
  expect(container.querySelector('[data-testid=event-approval-required-warning]')).toBeNull();
  await act(async () => jest.advanceTimersByTime(60000));
  expect(container.querySelector('[data-testid=event-reg-open]').textContent).toBe('Открыть регистрацию');
});

test('invalid dates and times cannot be saved', async () => {
  for (const value of ['31/02/2030 12:00', '10/10/2030 24:00', '10/10/2030 12:60', '10/10/2030']) {
    act(() => Simulate.change(container.querySelector('[data-testid=event-registration_starts_at]'), { target: { value } }));
    await act(async () => jest.advanceTimersByTime(701));
    expect(api.updateEvent).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Введите дату и время в формате');
  }
});

test('saved values display as day/month/year and 24-hour time', async () => {
  api.getEvent.mockResolvedValue({ name: 'Event', registration_starts_at: new Date('2030-12-31T23:05').toISOString() });
  await act(async () => { root.unmount(); root = createRoot(container); root.render(<EventSettings />); });
  const input = container.querySelector('[data-testid=event-registration_starts_at]');
  expect(input.value).toBe('31/12/2030 23:05');
  act(() => Simulate.change(input, { target: { value: '01/01/2031 00:00' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledWith('4', expect.objectContaining({ registration_starts_at: new Date('2031-01-01T00:00').toISOString() }));
});

test('typing only digits inserts date and time separators for both fields', async () => {
  for (const key of ['registration_starts_at', 'registration_ends_at']) {
    const input = container.querySelector(`[data-testid=event-${key}]`);
    expect(input.inputMode).toBe('numeric');
    for (const digit of '311220302305') {
      act(() => Simulate.change(input, { target: { value: input.value + digit } }));
    }
    expect(input.value).toBe('31/12/2030 23:05');
    act(() => Simulate.change(input, { target: { value: input.value.slice(0, -1) } }));
    expect(input.value).toBe('31/12/2030 23:0');
    act(() => Simulate.change(input, { target: { value: '' } }));
    expect(input.value).toBe('');
  }
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_starts_at]'), { target: { value: '311220302305' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledWith('4', expect.objectContaining({ registration_starts_at: new Date('2030-12-31T23:05').toISOString() }));
});

test('remaining date template stays visible while entering and deleting digits', () => {
  expect(container.textContent).not.toContain('Вводите только цифры');
  for (const key of ['registration_starts_at', 'registration_ends_at']) {
    const input = container.querySelector(`[data-testid=event-${key}]`);
    const template = container.querySelector(`[data-testid=event-${key}-template]`);
    expect(template.textContent).toBe('дд/мм/гггг чч:мм');
    for (const [value, remaining] of [['3', 'д/мм/гггг чч:мм'], ['31', '/мм/гггг чч:мм'], ['31122030', ' чч:мм'], ['311220302305', ''], ['', 'дд/мм/гггг чч:мм']]) {
      act(() => Simulate.change(input, { target: { value } }));
      expect(template.textContent).toBe(remaining);
    }
  }
});

test('registration can be opened manually before the scheduled start', async () => {
  jest.setSystemTime(new Date('2030-10-10T10:00'));
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_starts_at]'), { target: { value: '101020301200' } }));
  act(() => Simulate.change(container.querySelector('[data-testid=event-registration_ends_at]'), { target: { value: '101020301500' } }));
  const checkbox = container.querySelector('[data-testid=event-reg-open]');
  expect(checkbox.disabled).toBe(false);
  expect(checkbox.textContent).toBe('Открыть регистрацию');
  await act(async () => Simulate.click(checkbox));
  expect(checkbox.textContent).toBe('Закрыть регистрацию');
  expect(container.querySelector('[data-testid=event-approval-required-warning]')).toBeNull();
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({
    registration_starts_at: new Date('2030-10-10T12:00').toISOString(),
    registration_ends_at: new Date('2030-10-10T15:00').toISOString(),
  }));
  await act(async () => jest.advanceTimersByTime(5 * 60 * 60 * 1000));
  expect(checkbox.textContent).toBe('Открыть регистрацию');
  expect(checkbox.disabled).toBe(true);
});

test('participant deletion date uses the numeric template, saves and can be cleared', async () => {
  const input = container.querySelector('[data-testid=event-participant_data_delete_at]');
  const template = container.querySelector('[data-testid=event-participant_data_delete_at-template]');
  expect(template.textContent).toBe('дд/мм/гггг чч:мм');
  act(() => Simulate.change(input, { target: { value: '311220302305' } }));
  expect(input.value).toBe('31/12/2030 23:05');
  expect(template.textContent).toBe('');
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({
    participant_data_delete_at: new Date('2030-12-31T23:05').toISOString(),
  }));
  act(() => Simulate.change(input, { target: { value: '' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({ participant_data_delete_at: null }));
});

test('invalid participant deletion date is rejected and server errors appear by the field', async () => {
  const input = container.querySelector('[data-testid=event-participant_data_delete_at]');
  act(() => Simulate.change(input, { target: { value: '310220301200' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).not.toHaveBeenCalled();
  expect(input.getAttribute('aria-invalid')).toBe('true');
  act(() => Simulate.change(input, { target: { value: '311220301200' } }));
  api.updateEvent.mockRejectedValue({ field_errors: { participant_data_delete_at: 'Неверная дата удаления' } });
  await act(async () => jest.advanceTimersByTime(701));
  expect(container.textContent).toContain('Неверная дата удаления');
  expect(input.getAttribute('aria-invalid')).toBe('true');
});

test('settings do not offer a custom agreement text editor', () => {
  expect(container.querySelector('[data-testid=event-agreement-text]')).toBeNull();
  expect(container.textContent).not.toContain('Текст согласия на обработку персональных данных');
});

test('donation amount persists with event settings and stays visible after save', async () => {
  const input = container.querySelector('[data-testid="event-donation-amount"]');
  expect(input.value).toBe('');
  await act(async () => Simulate.change(input, { target: { value: '12.30' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledWith('4', expect.objectContaining({ donation_amount: '12.30' }));
  expect(container.querySelector('[data-testid="event-donation-amount"]').value).toBe('12.30');
});


test('registration opens and closes immediately without saving other drafts', async () => {
  const button = container.querySelector('[data-testid=event-reg-open]');
  expect(button.disabled).toBe(false);
  expect(button.textContent).toBe('Открыть регистрацию');
  act(() => Simulate.change(container.querySelector('[data-testid=event-name-input]'), { target: { value: '' } }));
  await act(async () => Simulate.click(button));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', { registration_open: true });
  expect(button.textContent).toBe('Закрыть регистрацию');
  await act(async () => Simulate.click(button));
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', { registration_open: false });
  expect(button.textContent).toBe('Открыть регистрацию');
  expect(container.querySelector('[data-testid=event-name-input]').value).toBe('');
});

test('unapproved registration cannot be toggled and explains approval on hover, click and focus', async () => {
  api.getEvent.mockResolvedValue({ name: 'Event', is_approved: false, registration_open: false });
  await act(async () => { root.unmount(); root = createRoot(container); root.render(<EventSettings />); });
  const button = container.querySelector('[data-testid=event-reg-open]');
  const control = container.querySelector('[data-testid=event-reg-control]');
  expect(button.disabled).toBe(true);
  for (const trigger of [Simulate.mouseEnter, Simulate.click, Simulate.focus]) {
    act(() => trigger(control));
    expect(container.querySelector('[role=tooltip]').textContent).toBe('Мероприятие должно быть одобрено администратором.');
    expect(button.textContent).toBe('Открыть регистрацию');
    act(() => Simulate.mouseLeave(control));
    expect(container.querySelector('[role=tooltip]')).toBeNull();
  }
  expect(api.updateEvent).not.toHaveBeenCalled();
});


test('new edits during a save remain visible and are saved afterwards in order', async () => {
  let finish;
  api.updateEvent.mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
  const input = container.querySelector('[data-testid=event-name-input]');
  act(() => Simulate.change(input, { target: { value: 'First' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledTimes(1);
  act(() => Simulate.change(input, { target: { value: 'Second' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledTimes(1);
  await act(async () => finish());
  expect(input.value).toBe('Second');
  expect(api.updateEvent).toHaveBeenLastCalledWith('4', expect.objectContaining({ name: 'Second' }));
  expect(container.querySelector('[role=status]').textContent).toBe('Изменения сохранены');
});

test('failed autosave can be retried without losing the draft', async () => {
  api.updateEvent.mockRejectedValueOnce({ message_ru: 'Сеть недоступна' });
  act(() => Simulate.change(container.querySelector('[data-testid=event-name-input]'), { target: { value: 'Draft' } }));
  await act(async () => jest.advanceTimersByTime(701));
  expect(container.textContent).toContain('Не удалось сохранить изменения');
  expect(container.querySelector('[data-testid=event-name-input]').value).toBe('Draft');
  const retry = [...container.querySelectorAll('button')].find((button) => button.textContent === 'Повторить');
  act(() => Simulate.click(retry));
  await act(async () => jest.advanceTimersByTime(701));
  expect(api.updateEvent).toHaveBeenCalledTimes(2);
  expect(container.querySelector('[role=status]').textContent).toBe('Изменения сохранены');
});

test('registration failure preserves the previous state and permits retry', async () => {
  api.updateEvent.mockRejectedValueOnce({ message_ru: 'Не удалось открыть регистрацию' });
  const button = container.querySelector('[data-testid=event-reg-open]');
  await act(async () => Simulate.click(button));
  expect(button.textContent).toBe('Открыть регистрацию');
  expect(button.disabled).toBe(false);
  expect(mockNotify).toHaveBeenCalledWith('Не удалось открыть регистрацию', 'error');
  await act(async () => Simulate.click(button));
  expect(button.textContent).toBe('Закрыть регистрацию');
});
