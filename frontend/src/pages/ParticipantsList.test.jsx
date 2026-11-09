import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import * as XLSX from 'xlsx';
import ParticipantsList from './ParticipantsList';
import * as api from '../mock/api';

jest.mock('react-router-dom', () => ({ useParams: () => ({ eventId: '7' }), useNavigate: () => jest.fn() }));
jest.mock('../mock/api', () => ({ getEvent: jest.fn(), getForm: jest.fn(), listParticipants: jest.fn(), createParticipant: jest.fn() }));
jest.mock('xlsx', () => ({ ...jest.requireActual('xlsx'), writeFile: jest.fn() }));
let root, container;
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  jest.clearAllMocks();
  api.getEvent.mockResolvedValue({ donation_mode: "fixed" });
  container = document.createElement('div'); document.body.appendChild(container); root = createRoot(container);
});
afterEach(() => { act(() => root.unmount()); container.remove(); });
async function exportQuestions(titles) {
  const fields = titles.map((title, index) => ({ id: index + 7, title, type: 'file' }));
  api.getForm.mockResolvedValue({ fields });
  api.listParticipants.mockResolvedValue([{ id: 1, full_name: 'Test Person', email: 'person@example.com', status: 'pending',
    answers: Object.fromEntries(fields.map((field) => [field.id, [`answer-${field.id}.pdf`]])) }]);
  await act(async () => root.render(<ParticipantsList />));
  await act(async () => Simulate.click(container.querySelector('[data-testid="participants-export"]')));
  const sheet = XLSX.writeFile.mock.calls[0][0].Sheets['Участники'];
  return XLSX.utils.sheet_to_json(sheet, { header: 1 });
}

test('question titles cannot overwrite built-in export columns', async () => {
  const [headers, row] = await exportQuestions(['Почта', 'Статус', 'ФИО', '#']);
  expect(headers).toEqual(['#', 'ФИО', 'Почта', 'Статус', 'Тип регистрации', 'Сумма пожертвования, ₽', 'Пожертвование', 'Почта (#7)', 'Статус (#8)', 'ФИО (#9)', '# (#10)']);
  expect(row).toEqual([1, 'Test Person', 'person@example.com', 'На проверке', 'Условия не зафиксированы', '', 'Условия не зафиксированы', 'answer-7.pdf', 'answer-8.pdf', 'answer-9.pdf', 'answer-10.pdf']);
});

test('duplicate, generated and object-property names retain separate export columns', async () => {
  const [headers, row] = await exportQuestions(['Почта', 'Почта (#7)', 'Документ', 'Документ', '__proto__', 'constructor']);
  expect(new Set(headers).size).toBe(headers.length);
  expect(headers).toHaveLength(13);
  expect(row.slice(7)).toEqual(Array.from({ length: 6 }, (_, index) => `answer-${index + 7}.pdf`));
});

test('exports hidden answers and every participant regardless of filters and pagination', async () => {
  api.getForm.mockResolvedValue({ fields: [{ id: 9, title: 'Город проживания', type: 'text' }, { id: 10, title: 'Согласие', type: 'agreement' }] });
  const participants = Array.from({ length: 21 }, (_, index) => ({
    id: index + 1, full_name: `Person ${index + 1}`, email: `person${index + 1}@example.com`,
    status: 'pending', answers: { 9: `City ${index + 1}` },
  }));
  api.listParticipants.mockResolvedValue(participants);
  await act(async () => root.render(<ParticipantsList />));
  const download = async () => {
    await act(async () => Simulate.click(container.querySelector('[data-testid="participants-export"]')));
    const calls = XLSX.writeFile.mock.calls;
    return XLSX.utils.sheet_to_json(calls[calls.length - 1][0].Sheets['Участники'], { header: 1 });
  };
  const allRows = await download();
  expect(allRows[0]).toEqual(['#', 'ФИО', 'Почта', 'Статус', 'Тип регистрации', 'Сумма пожертвования, ₽', 'Пожертвование', 'Город проживания']);
  expect(allRows).toHaveLength(22);
  expect(allRows[21]).toEqual([21, 'Person 21', 'person21@example.com', 'На проверке', 'Условия не зафиксированы', '', 'Условия не зафиксированы', 'City 21']);
  await act(async () => Simulate.click(container.querySelector('[data-testid="pagination-next"]')));
  expect(await download()).toEqual(allRows);
  for (const id of ['email', 'status', '9']) {
    await act(async () => Simulate.click(container.querySelector(`[data-testid="col-toggle-${id}"]`)));
  }
  await act(async () => Simulate.doubleClick(container.querySelector('[data-testid="col-toggle-email"]')));
  await act(async () => Simulate.change(container.querySelector('[data-testid="col-filter-email"] input'), { target: { value: 'no-match' } }));
  await act(async () => Simulate.click(container.querySelector('[data-testid="col-filter-apply-email"]')));
  expect(await download()).toEqual(allRows);
});

async function openCreate() {
  api.getForm.mockResolvedValue({ fields: [] });
  api.listParticipants.mockResolvedValue([]);
  await act(async () => root.render(<ParticipantsList />));
  await act(async () => Simulate.click(container.querySelector('[data-testid="participants-add"]')));
}
const input = (name) => container.querySelector(`[name="${name}"]`);
const fill = async (name, value) => act(async () => Simulate.change(input(name), { target: { value } }));
const submit = () => act(async () => Simulate.submit(container.querySelector('#participant-create-form')));

test('add opens a modal, validates input and adds the returned participant to the list', async () => {
  await openCreate();
  expect(container.querySelector('[data-testid="participant-create-modal"]')).not.toBeNull();
  await submit();
  expect(api.createParticipant).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Введите ФИО.');
  await fill('full_name', '  Иван Иванов  '); await fill('email', 'ivan@example.com');
  let resolve;
  api.createParticipant.mockImplementationOnce(() => new Promise((done) => { resolve = done; }));
  await submit(); await submit();
  expect(api.createParticipant).toHaveBeenCalledTimes(1);
  expect(api.createParticipant).toHaveBeenCalledWith('7', { full_name: 'Иван Иванов', email: 'ivan@example.com' }, []);
  expect(container.querySelector('[data-testid="participant-create-submit"]').disabled).toBe(true);
  await act(async () => Simulate.click(container.querySelector('[data-testid="participant-create-modal-close"]')));
  expect(container.querySelector('[data-testid="participant-create-modal"]')).not.toBeNull();
  await act(async () => resolve({ id: 42, full_name: 'Иван Иванов', email: 'ivan@example.com', status: 'pending', answers: {} }));
  expect(container.querySelector('[data-testid="participant-create-modal"]')).toBeNull();
  expect(container.querySelector('[data-testid="participant-link-42"]').textContent).toBe('Иван Иванов');
  expect(container.querySelector('[data-testid="stat-total"]').textContent).toContain('1');
});

test('failed creation keeps entered values for retry and cancel creates nothing', async () => {
  await openCreate();
  await fill('full_name', 'Иван'); await fill('email', 'ivan@example.com');
  api.createParticipant.mockRejectedValueOnce({ message_ru: 'Сервис недоступен.' });
  await submit();
  expect(container.textContent).toContain('Сервис недоступен.');
  expect(input('full_name').value).toBe('Иван');
  expect(input('email').value).toBe('ivan@example.com');
  expect(container.querySelector('[data-testid="participant-create-submit"]').disabled).toBe(false);
  await act(async () => Simulate.click(container.querySelector('[data-testid="participant-create-modal-close"]')));
  expect(container.querySelector('[data-testid="participant-create-modal"]')).toBeNull();
  expect(api.createParticipant).toHaveBeenCalledTimes(1);
});

test('donation status is shown only when supplied for a positive event amount', async () => {
  api.getForm.mockResolvedValue({ fields: [] });
  api.listParticipants.mockResolvedValue([{ id: 1, full_name: 'Donor', email: 'donor@example.test', status: 'pending', answers: {},
    donation: { status: 'paid', label: 'Пожертвование получено' } }]);
  await act(async () => root.render(<ParticipantsList />));
  expect(container.querySelector('table').textContent).toContain('Пожертвование получено');
});

test('zero amount explicitly renders free registration', async () => {
  api.getForm.mockResolvedValue({ fields: [] });
  api.listParticipants.mockResolvedValue([{ id: 1, full_name: 'Free', email: 'free@example.test', status: 'pending', answers: {}, donation: { status: "not_required", label: "Бесплатно", amount: "0.00" } }]);
  await act(async () => root.render(<ParticipantsList />));
  expect(container.querySelector('table').textContent).toContain('Бесплатно');
  expect(container.querySelector('table').textContent).toContain('0 ₽');
});

test('mixed registrations have independent amount, status and filters with numeric Excel values', async () => {
  api.getForm.mockResolvedValue({ fields: [] });
  api.listParticipants.mockResolvedValue([
    { id: 1, full_name: 'Москва', status: 'pending', answers: {}, donation: { status: 'pending', amount: '100.00', label: 'Ожидается пожертвование' } },
    { id: 2, full_name: 'Мытищи', status: 'accepted', answers: {}, donation: { status: 'not_required', amount: '0.00', label: 'Бесплатно' } },
    { id: 3, full_name: 'Новосибирск', status: 'pending', answers: {}, donation: { status: 'paid', amount: '50.00', label: 'Пожертвование получено' } },
  ]);
  await act(async () => root.render(<ParticipantsList />));
  const stats = container.querySelector('[data-testid="donation-statistics"]').textContent;
  expect(stats).toContain('Бесплатные: 1'); expect(stats).toContain('Ожидается: 1');
  await act(async () => Simulate.change(container.querySelector('[aria-label="Тип регистрации"]'), { target: { value: 'free' } }));
  expect(container.querySelector('[data-testid="participant-link-2"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="participant-link-1"]')).toBeNull();
  await act(async () => Simulate.change(container.querySelector('[aria-label="Тип регистрации"]'), { target: { value: 'donation' } }));
  await act(async () => Simulate.change(container.querySelector('[aria-label="Статус пожертвования"]'), { target: { value: 'paid' } }));
  expect(container.querySelector('[data-testid="participant-link-3"]')).not.toBeNull();
  expect(container.querySelector('[data-testid="participant-link-1"]')).toBeNull();
  await act(async () => Simulate.click(container.querySelector('[data-testid="participants-export"]')));
  const rows = XLSX.utils.sheet_to_json(XLSX.writeFile.mock.calls[0][0].Sheets['Участники'], { header: 1 });
  const amountColumn = rows[0].indexOf('Сумма пожертвования, ₽');
  expect(rows.map((row) => row[amountColumn]).slice(1)).toEqual([100, 0, 50]);
});

test('manual registration requires the pricing answer and sends it to the server', async () => {
  const fields = [{ id: 7, type: 'radio', title: 'Город', options: ['Москва', 'Мытищи'], required: true }];
  api.getEvent.mockResolvedValue({ donation_mode: 'answer', donation_rule: { question_id: 7 } });
  api.getForm.mockResolvedValue({ fields }); api.listParticipants.mockResolvedValue([]);
  await act(async () => root.render(<ParticipantsList />));
  await act(async () => Simulate.click(container.querySelector('[data-testid="participants-add"]')));
  await fill('full_name', 'Иван'); await fill('email', 'ivan@example.test');
  await submit();
  expect(api.createParticipant).not.toHaveBeenCalled();
  expect(container.textContent).toContain('Выберите ответ на вопрос, определяющий сумму.');
  await act(async () => Simulate.change(container.querySelector('[aria-label="Ответ для суммы пожертвования"]'), { target: { value: 'Мытищи' } }));
  api.createParticipant.mockResolvedValue({ id: 44, full_name: 'Иван', status: 'pending', answers: {}, donation: { status: 'not_required', amount: '0.00', label: 'Бесплатно' } });
  await submit();
  expect(api.createParticipant).toHaveBeenCalledWith('7', { full_name: 'Иван', email: 'ivan@example.test', donation_answer: { value: 'Мытищи' } }, fields);
  expect(container.querySelector('table').textContent).toContain('Бесплатно');
});
