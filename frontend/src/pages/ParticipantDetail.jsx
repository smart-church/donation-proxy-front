import React, { useEffect, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Edit3, Mail, Trash2, Save, X } from "lucide-react";
import * as api from "../mock/api";
import AttachmentList from "../components/AttachmentList";
import Modal from "../components/Modal";
import { useApp } from "../components/AppContext";

const STATUS_OPTIONS = [
  { value: "accepted", label: "Принят" },
  { value: "pending", label: "На проверке" },
  { value: "rejected", label: "Отклонён" },
];

export default function ParticipantDetail() {
  const { id } = useParams();
  const [search] = useSearchParams();
  const eventId = search.get("event");
  const navigate = useNavigate();
  const { notify } = useApp();
  const [participant, setParticipant] = useState(null);
  const [form, setForm] = useState({ fields: [] });
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState({});
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [saving, setSaving] = useState(false);
  const [editError, setEditError] = useState("");
  const [checkingDonation, setCheckingDonation] = useState(false);
  const [donationError, setDonationError] = useState("");

  useEffect(() => {
    if (!eventId) return;
    (async () => {
      const [p, f] = await Promise.all([api.getParticipant(eventId, id), api.getForm(eventId)]);
      setParticipant(p);
      setForm(f);
      setDraft(p?.answers || {});
    })();
  }, [id, eventId]);

  if (!participant) {
    return (
      <div className="surface p-10 text-center" style={{ color: "var(--text-muted)" }}>
        <span className="spinner" /> Загружаем участника…
      </div>
    );
  }

  const changeStatus = async (s) => {
    try {
      await api.updateParticipant(eventId, id, { status: s });
      setParticipant({ ...participant, status: s });
      notify("Статус обновлён", "success");
    } catch (error) {
      notify(error.message_ru || "Не удалось изменить статус", "error");
    }
  };

  const saveEdits = async () => {
    setSaving(true);
    const fullNameField = form.fields.find((f) => f.type === "full_name");
    const emailField = form.fields.find((f) => f.type === "email");
    const fullName = fullNameField ? String(draft[fullNameField.id] || "").trim() : participant.full_name;
    const email = emailField ? String(draft[emailField.id] || "").trim() : participant.email;
    if (!fullName) {
      setEditError("Заполните поле ФИО.");
      setSaving(false);
      return;
    }
    if (!/^\S+@\S+\.\S+$/.test(email)) {
      setEditError("Введите корректный email.");
      setSaving(false);
      return;
    }
    setEditError("");
    try {
      await api.updateParticipant(eventId, id, {
        answers: draft,
        full_name: fullName,
        email,
      });
      setParticipant({ ...participant, answers: draft, full_name: fullName, email });
      setEditing(false);
      notify("Изменения сохранены", "success");
    } catch (error) {
      setEditError(error.message_ru || "Не удалось сохранить изменения.");
    } finally {
      setSaving(false);
    }
  };

  const del = async () => {
    try {
      await api.deleteParticipant(eventId, id);
      notify("Участник удалён", "success");
      navigate(`/events/${eventId}/participants`);
    } catch (error) {
      notify(error.message_ru || "Не удалось удалить участника", "error");
    }
  };

  return (
    <div className="max-w-4xl">
      <div className="text-xs mb-2" style={{ color: "var(--text-muted)" }}>
        Участники &nbsp;›&nbsp; {participant.full_name}
      </div>

      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-2xl font-extrabold">{participant.full_name || "—"}</h1>
          <div className="text-sm mt-1" style={{ color: "var(--text-dim)" }}>{participant.email}</div>
        </div>
        <div className="flex items-center gap-2">
          {!editing ? (
            <button onClick={() => { setEditing(true); setEditError(""); }} className="btn btn-ghost" data-testid="participant-edit-btn">
              <Edit3 size={14} /> Редактировать
            </button>
          ) : (
            <>
              <button onClick={() => { setEditing(false); setDraft(participant.answers); }} className="btn btn-ghost">
                <X size={14} /> Отмена
              </button>
              <button onClick={saveEdits} disabled={saving} className="btn btn-primary" data-testid="participant-save-btn">
                {saving ? <span className="spinner" /> : <Save size={14} />} Сохранить
              </button>
            </>
          )}
          <button
            onClick={() => navigate(`/events/${eventId}/mail/create?to=${encodeURIComponent(participant.email)}`)}
            className="btn btn-ghost"
            data-testid="participant-mail-btn"
          >
            <Mail size={14} /> Написать письмо
          </button>
          <button onClick={() => setConfirmDelete(true)} className="btn btn-outline-danger" data-testid="participant-delete-btn">
            <Trash2 size={14} /> Удалить
          </button>
        </div>
      </div>

      <div className="grid md:grid-cols-3 gap-3 mb-6">
        <div className="surface p-4 md:col-span-1">
          <div className="text-xs mb-1" style={{ color: "var(--text-muted)" }}>Статус анкеты</div>
          <select
            value={participant.status}
            onChange={(e) => changeStatus(e.target.value)}
            className="input mt-1"
            data-testid="participant-status"
          >
            {STATUS_OPTIONS.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div className="surface p-4">
          <div className="text-xs mb-1" style={{ color: "var(--text-muted)" }}>Дата регистрации</div>
          <div className="text-sm font-medium">{participant.registered_at ? new Date(participant.registered_at).toLocaleString("ru-RU") : "—"}</div>
        </div>
        {participant.donation && <div className="surface p-4 space-y-2" data-testid="participant-donation">
          <div className="text-xs" style={{ color: "var(--text-muted)" }}>Пожертвование</div>
          <div className="text-sm font-semibold">{participant.donation.label}</div>
          <div className="text-sm">Сумма пожертвования: {participant.donation.amount == null ? "—" : `${participant.donation.amount} ₽`}</div>
          {participant.donation_basis?.question_title && <div className="text-sm">Основание: {participant.donation_basis.question_title} — {participant.donation_basis.option}</div>}
          {participant.donation.paid_amount != null && <div className="text-sm">Получено: {participant.donation.paid_amount} ₽</div>}
          {participant.donation.paid_at && <div className="text-sm">Дата поступления: {new Date(participant.donation.paid_at).toLocaleString("ru-RU")}</div>}
          {participant.donation.last_checked_at && <div className="text-xs">Последняя сверка: {new Date(participant.donation.last_checked_at).toLocaleString("ru-RU")}</div>}
          {participant.donation.donation_url && <a className="link text-sm" href={participant.donation.donation_url} target="_blank" rel="noopener noreferrer">Ссылка для пожертвования</a>}
          {donationError && <p role="alert" className="text-sm" style={{ color: "var(--danger)" }}>{donationError}</p>}
          {participant.donation.donation_url && <button className="btn btn-ghost" disabled={checkingDonation} onClick={async () => {
            setCheckingDonation(true); setDonationError("");
            try {
              const response = await api.checkParticipantDonation(eventId, id);
              setParticipant((current) => ({ ...current, donation: response.donation }));
              if (response.check_message) setDonationError(response.check_message);
              else if (response.donation?.last_error) setDonationError("Не удалось подтвердить актуальное поступление. Показан последний сохранённый статус.");
            } catch (err) { setDonationError(err.message_ru || "Не удалось проверить поступление."); }
            finally { setCheckingDonation(false); }
          }}>{checkingDonation ? "Проверяем…" : "Проверить поступление"}</button>}
        </div>}
      </div>

      <div className="surface p-6">
        <h3 className="text-sm font-bold uppercase tracking-wider mb-4" style={{ color: "var(--text-muted)" }}>
          Ответы анкеты
        </h3>
        {editError && <div className="text-sm mb-4" role="alert" style={{ color: "var(--danger)" }}>{editError}</div>}
        <div className="grid gap-4">
          {form.fields.filter((f) => f.type !== "filler" && f.type !== "agreement" && !f.hidden).map((f) => (
            <div key={f.id}>
              <div className="label">{f.title}</div>
              {f.type === "file" ? (
                <AttachmentList eventId={eventId} files={(participant.file_answers || []).find((answer) => String(answer.field_id) === String(f.id))?.files || []} />
              ) : editing ? (
                <FieldInput
                  field={f}
                  value={draft[f.id]}
                  onChange={(v) => setDraft({ ...draft, [f.id]: v })}
                />
              ) : (
                <div className="text-sm" style={{ color: "var(--text)" }}>
                  {renderVal(participant.answers?.[f.id])}
                </div>
              )}
            </div>
          ))}
        </div>
      </div>

      <Modal
        open={confirmDelete}
        onClose={() => setConfirmDelete(false)}
        title="Удалить участника?"
        testid="delete-participant-modal"
        footer={
          <>
            <button onClick={() => setConfirmDelete(false)} className="btn btn-ghost">Отмена</button>
            <button onClick={del} className="btn btn-danger" data-testid="confirm-delete-participant">
              Удалить
            </button>
          </>
        }
      >
        <p className="text-sm">
          Действие нельзя отменить. Участник <b>{participant.full_name}</b> будет удалён без возможности восстановления.
        </p>
      </Modal>
    </div>
  );
}

function renderVal(v) {
  if (v == null || v === "") return <span style={{ color: "var(--text-muted)" }}>—</span>;
  if (Array.isArray(v)) return v.join(", ");
  return String(v);
}

function FieldInput({ field, value, onChange }) {
  if (field.type === "textarea")
    return <textarea rows={3} className="input" value={value || ""} onChange={(e) => onChange(e.target.value)} />;
  if (field.type === "date")
    return <input type="date" className="input" value={value || ""} onChange={(e) => onChange(e.target.value)} />;
  if (field.type === "radio")
    return (
      <div className="flex flex-wrap gap-2">
        {(field.options || []).map((o) => (
          <label key={o} className={`chip cursor-pointer ${value === o ? "chip-brand" : ""}`}>
            <input type="radio" className="hidden" checked={value === o} onChange={() => onChange(o)} />
            {o}
          </label>
        ))}
      </div>
    );
  if (field.type === "checkbox") {
    const arr = Array.isArray(value) ? value : [];
    return (
      <div className="flex flex-wrap gap-2">
        {(field.options || []).map((o) => (
          <label key={o} className={`chip cursor-pointer ${arr.includes(o) ? "chip-brand" : ""}`}>
            <input
              type="checkbox"
              className="hidden"
              checked={arr.includes(o)}
              onChange={() => onChange(arr.includes(o) ? arr.filter((x) => x !== o) : [...arr, o])}
            />
            {o}
          </label>
        ))}
      </div>
    );
  }
  return (
    <input
      type={field.type === "email" ? "email" : "text"}
      maxLength={field.type === "email" || field.type === "full_name" ? 255 : 10000}
      className="input"
      value={value || ""}
      onChange={(e) => onChange(e.target.value)}
    />
  );
}
