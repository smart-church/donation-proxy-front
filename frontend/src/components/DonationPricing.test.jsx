import React, { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { Simulate } from 'react-dom/test-utils';
import DonationPricing from './DonationPricing';
let root, container, latest;
const fields = [{ id: 7, title: 'Город', type: 'radio', required: true, allow_other: true, options: ['Москва', 'Мытищи'] },
  { id: 8, title: 'Необязательный', type: 'radio', required: false, options: ['A'] }];
function Harness() {
  const [event, setEvent] = useState({ donation_mode: 'fixed', donation_amount: '100.00' });
  latest = event;
  return <DonationPricing event={event} fields={fields} errors={{}} onChange={(patch) => setEvent((current) => ({ ...current, ...patch }))} />;
}
beforeEach(() => {
  global.IS_REACT_ACT_ENVIRONMENT = true;
  container = document.createElement('div'); root = createRoot(container);
  act(() => root.render(<Harness />));
});
afterEach(() => act(() => root.unmount()));
const choose = (label, value) => act(() => Simulate.change(container.querySelector(`[aria-label="${label}"]`), { target: { value } }));
test('configures every choice with explicit zero and a separate Other amount', () => {
  choose('Режим пожертвования', 'answer');
  expect(container.querySelector('[aria-label="Вопрос суммы пожертвования"]').textContent).not.toContain('Необязательный');
  choose('Вопрос суммы пожертвования', '7');
  expect(latest.donation_rule.answers).toEqual([{ option: 'Москва', amount: '' }, { option: 'Мытищи', amount: '' }]);
  choose('Сумма: Москва', '100'); choose('Сумма: Мытищи', '0'); choose('Сумма: Другое (свой вариант)', '50');
  expect(latest.donation_rule).toEqual({ question_id: 7, answers: [{ option: 'Москва', amount: '100' }, { option: 'Мытищи', amount: '0' }], other_amount: '50' });
  choose('Режим пожертвования', 'none');
  expect(latest.donation_rule).toBeNull();
  expect(container.querySelector('input')).toBeNull();
});
