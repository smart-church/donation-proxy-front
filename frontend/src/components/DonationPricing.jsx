import React from "react";

export default function DonationPricing({ event, fields, disabled, errors, onChange }) {
  const mode = event.donation_mode || "fixed";
  const rule = event.donation_rule;
  const questions = fields.filter((field) => field.type === "radio" && field.required);
  const question = questions.find((field) => String(field.id) === String(rule?.question_id));
  const options = question?.options || [];
  const amountInput = (label, value, change) => <label className="grid gap-2 sm:grid-cols-2 sm:items-center text-sm">
    <span>{label}</span>
    <input aria-label={`Сумма: ${label}`} className="input" type="number" min="0" max="1000000" step="0.01"
      value={value ?? ""} disabled={disabled} onChange={(e) => change(e.target.value)} placeholder="Введите сумму, 0 — бесплатно" />
  </label>;
  return <div className="space-y-4" data-testid="donation-pricing">
    <label className="label">Пожертвование
      <select aria-label="Режим пожертвования" className="input mt-1" value={mode} disabled={disabled}
        onChange={(e) => onChange({ donation_mode: e.target.value, donation_rule: null })}>
        <option value="none">Без пожертвования</option>
        <option value="fixed">Одна сумма для всех</option>
        <option value="answer">Сумма зависит от ответа</option>
      </select>
    </label>
    {mode === "fixed" && <div>
      <label className="label" htmlFor="donation-amount">Сумма пожертвования, ₽</label>
      <input id="donation-amount" data-testid="event-donation-amount" type="number" min="0" max="1000000" step="0.01"
        className="input" value={event.donation_amount ?? ""} disabled={disabled}
        onChange={(e) => onChange({ donation_amount: e.target.value })} placeholder="Не задана" />
      {errors.donation_amount && <p role="alert" className="text-sm">{errors.donation_amount}</p>}
    </div>}
    {mode === "answer" && <>
      <label className="label">Вопрос, определяющий сумму
        <select aria-label="Вопрос суммы пожертвования" className="input mt-1" disabled={disabled} value={rule?.question_id || ""}
          onChange={(e) => {
            const selected = questions.find((field) => String(field.id) === e.target.value);
            onChange({ donation_rule: selected ? { question_id: selected.id, other_amount: null,
              answers: selected.options.map((option) => ({ option, amount: "" })) } : null });
          }}>
          <option value="">Выберите обязательный вопрос с одним вариантом ответа</option>
          {questions.map((field) => <option key={field.id} value={field.id}>{field.title}</option>)}
        </select>
      </label>
      {options.map((option) => <React.Fragment key={option}>
        {amountInput(option, rule.answers.find((answer) => answer.option === option)?.amount, (amount) =>
          onChange({ donation_rule: { ...rule, answers: options.map((name) => ({ option: name,
            amount: name === option ? amount : rule.answers.find((answer) => answer.option === name)?.amount ?? "" })) } }))}
      </React.Fragment>)}
      {question?.allow_other && amountInput("Другое (свой вариант)", rule.other_amount, (amount) =>
        onChange({ donation_rule: { ...rule, other_amount: amount } }))}
      {!questions.length && <p className="text-sm">Добавьте в анкету обязательный вопрос с одним вариантом ответа.</p>}
    </>}
    {(errors.donation_rule || errors.donation_mode) && <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>{errors.donation_rule || errors.donation_mode}</p>}
    <p className="text-xs" style={{ color: "var(--text-muted)" }}>0 ₽ — мероприятие без пожертвований. Изменения действуют для новых регистраций. Суммы существующих участников сохраняются.</p>
  </div>;
}
