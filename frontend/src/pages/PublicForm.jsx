import AgreementDocument from "../components/AgreementDocument";
import { ResourceList } from "../components/FormResources";
import React, { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Check, AlertTriangle } from "lucide-react";
import * as api from "../mock/api";
import PublicFileAnswer from "../components/PublicFileAnswer";
import SafeHtml from "../components/SafeHtml";
import churchLogo from "../assets/church-logo.png";
import { newSubmissionKey } from "../lib/donationNavigation";

// Public form page — no auth
export function PublicForm() {
  const { id: eventId } = useParams();
  const [ev, setEv] = useState(null);
  const [form, setForm] = useState({ fields: [] });
  const [data, setData] = useState({});
  const [customValues, setCustomValues] = useState({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const navigate = useNavigate();
  const uploadSession = useRef(null);
  const submissionKey = useRef(null);
  const submittingRef = useRef(false);
  const [busyFields, setBusyFields] = useState({});
  const getSession = () => {
    const session = uploadSession.current;
    if (!session || session.eventId !== eventId) return Promise.reject(new Error("Анкета изменилась"));
    if (!session.promise) session.promise = api.createFormUploadSession(eventId, session.abort.signal)
      .then((result) => result.token).catch((error) => { session.promise = null; throw error; });
    return session.promise;
  };

  useEffect(() => {
    const session = { eventId, promise: null, abort: new AbortController() };
    uploadSession.current = session;
    submissionKey.current = null;
    let alive = true;
    setEv(null); setData({}); setCustomValues({}); setBusyFields({}); setError("");
    api.getPublicForm(eventId, session.abort.signal).then((publicForm) => {
      if (!alive) return;
      setEv(publicForm.event); setForm({ fields: publicForm.fields });
    }).catch((err) => { if (alive) setError(err.message_ru || "Не удалось загрузить анкету."); });
    return () => { alive = false; session.abort.abort(); };
  }, [eventId]);

  if (error && !ev) {
    return (
      <PublicShell title="Анкета недоступна" white>
        <div role="alert" className="text-base" style={{ color: "var(--danger)" }}>{error}</div>
      </PublicShell>
    );
  }

  if (!ev) {
    return <div className="public-white min-h-screen grid place-items-center text-base" style={{ color: "var(--text-muted)", background: "var(--bg)" }}>Загрузка…</div>;
  }

  if (!ev.registration_open) {
    return (
      <PublicShell title={ev.name} prominentTitle white>
        <SafeHtml className="prose prose-base max-w-none" html={ev.closed_registration_description || "<p>Регистрация закрыта.</p>"} />
      </PublicShell>
    );
  }

  const visibleFields = form.fields.filter((f) => !f.hidden);
  const requiredFields = visibleFields.filter((f) => f.required && f.type !== "filler");
  const hasValue = (f) => {
    const v = data[f.id];
    if (f.type === "agreement") return v === "Подтверждаю";
    const hasCustom = Object.prototype.hasOwnProperty.call(customValues, f.id)
      && String(customValues[f.id]).trim().length > 0;
    if (Array.isArray(v)) return v.length > 0 || hasCustom;
    return (v && String(v).trim().length > 0) || hasCustom;
  };
  const customValuesAreValid = Object.values(customValues).every(
    (value) => String(value).trim().length > 0,
  );
  const isValid = requiredFields.every(hasValue) && customValuesAreValid;
  const filled = requiredFields.filter(hasValue).length;
  const progress = requiredFields.length === 0 ? 100 : Math.round((filled / requiredFields.length) * 100);

  const submit = async (e) => {
    e.preventDefault();
    if (!isValid || submittingRef.current || submitting || Object.values(busyFields).some(Boolean)) return;
    submittingRef.current = true;
    setError("");
    setSubmitting(true);
    try {
      const token = form.fields.some((f) => f.type === "file") ? await getSession() : undefined;
      if (!submissionKey.current) submissionKey.current = newSubmissionKey();
      const result = await api.submitParticipant(eventId, data, form.fields, customValues, token, submissionKey.current);
      if (result?.donation_url) {
        navigate(result.donation_url);
        return;
      }
      navigate(`/form/${eventId}/success`);
    } catch (err) {
      setError(err.message_ru || ev.fail_form_description || "Не удалось отправить анкету.");
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const setCustomValue = (fieldId, value) => {
    setCustomValues((current) => {
      const next = { ...current };
      if (value === undefined) delete next[fieldId];
      else next[fieldId] = value;
      return next;
    });
  };

  return (
    <PublicShell title={ev.name} prominentTitle cardLayout white headerContent={<>
      {ev.description && (
        <SafeHtml className="prose prose-base max-w-none mb-6" html={ev.description} />
      )}

      {/* progress */}
      <div className="mb-6">
        <div className="flex justify-between text-sm mb-1.5" style={{ color: "var(--text-dim)" }}>
          <span>Заполнено</span>
          <span style={{ color: "var(--brand)" }}>{filled}/{requiredFields.length}</span>
        </div>
        <div className="h-1.5 rounded-full overflow-hidden" style={{ background: "var(--bg-elev-2)" }}>
          <div className="h-full transition-all" style={{ width: `${progress}%`, background: "var(--brand)" }} />
        </div>
      </div>

      </>}>
      <form onSubmit={submit} className="public-question-list" data-testid="public-form">
        {visibleFields.map((f) => (
          <PublicField
            key={f.id}
            field={f}
            eventId={eventId}
            getSession={getSession}
            uploadEnabled={ev.public_upload_enabled}
            disabled={submitting}
            onUploadBusy={(busy) => setBusyFields((current) => current[f.id] === busy ? current : { ...current, [f.id]: busy })}
            value={data[f.id]}
            customValue={customValues[f.id]}
            onChange={(v) => setData((current) => ({ ...current, [f.id]: typeof v === "function" ? v(current[f.id] || []) : v }))}
            onCustomChange={(v) => setCustomValue(f.id, v)}
          />
        ))}
        {error && (
          <div role="alert" className="space-y-2" style={{ color: "var(--danger)" }}>
            {ev.fail_form_description && (
              <SafeHtml className="prose prose-base max-w-none" html={ev.fail_form_description} />
            )}
            <div className="text-base">{error}</div>
          </div>
        )}
        <div className="public-submit-row">
          <button type="submit" className="btn btn-primary public-submit w-full" disabled={!isValid || submitting || Object.values(busyFields).some(Boolean)} data-testid="public-form-submit">
            {submitting && <span className="spinner" />} Зарегистрироваться
          </button>
        </div>
      </form>
    </PublicShell>
  );
}

function optionName(option) {
  return typeof option === "object" && option !== null ? option.name : option;
}

function PublicField({ eventId, getSession, onUploadBusy, uploadEnabled, disabled, field, value, customValue, onChange, onCustomChange }) {
  if (field.type === "filler") {
    return (
      <section className="public-question-card">
        <h3 className="text-xl font-bold">{field.title}</h3>
        {field.description && <p className="text-base" style={{ color: "var(--text-dim)" }}>{field.description}</p>}
        <ResourceList publicView eventId={eventId} resources={field.resources} />
      </section>
    );
  }
  const label = (
    <div className="public-question-label" id={`question-${field.id}`}>
      <span>{field.title}</span>
      {field.required && <span className="public-required-badge">Обязательно</span>}
    </div>
  );
  return (
    <div className="public-question-card" role="group" aria-labelledby={`question-${field.id}`}>
      {label}
      {field.description && <div className="text-sm mb-2" style={{ color: "var(--text-muted)" }}>{field.description}</div>}
      <ResourceList publicView eventId={eventId} resources={field.resources} />
      {field.type === "agreement" ? (
        <>
          <AgreementDocument eventId={eventId} publicView />
          <label className="flex items-center gap-2 text-base">
            <input type="checkbox" required disabled={disabled} checked={value === "Подтверждаю"}
              onChange={(e) => onChange(e.target.checked ? "Подтверждаю" : "")} />
            Подтверждаю
          </label>
        </>
      ) : field.type === "file" ? (
        <PublicFileAnswer eventId={eventId} field={field} files={value || []} onChange={onChange}
          getSession={getSession} onBusyChange={onUploadBusy} enabled={uploadEnabled} disabled={disabled} />
      ) : field.type === "textarea" ? (
        <textarea rows={3} className="input !text-base" placeholder={field.placeholder} value={value || ""} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === "date" ? (
        <input type="date" className="input !text-base" value={value || ""} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === "email" ? (
        <input type="email" className="input !text-base" placeholder={field.placeholder} value={value || ""} onChange={(e) => onChange(e.target.value)} />
      ) : field.type === "radio" || field.type === "donation-radio" ? (
        <div className="space-y-2">
          {(field.options || []).map((o) => (
            <label key={optionName(o)} className="flex items-center gap-2 text-base">
              <input
                type="radio"
                name={field.id}
                checked={value === optionName(o) && customValue === undefined}
                onChange={() => { onCustomChange(undefined); onChange(optionName(o)); }}
              />
              {optionName(o)}
            </label>
          ))}
          {field.type === "radio" && field.allow_other && (
            <label className="flex items-center gap-2 text-base">
              <input
                type="radio"
                name={field.id}
                checked={customValue !== undefined}
                onChange={() => { onChange(""); onCustomChange(""); }}
              />
              Другое
              {customValue !== undefined && (
                <input
                  className="input !text-base"
                  maxLength={255}
                  placeholder="Введите свой вариант"
                  value={customValue}
                  onChange={(e) => onCustomChange(e.target.value)}
                />
              )}
            </label>
          )}
        </div>
      ) : field.type === "checkbox" ? (
        <div className="space-y-2">
          {(field.options || []).map((o) => {
            const arr = Array.isArray(value) ? value : [];
            const name = optionName(o);
            return (
              <label key={name} className="flex items-center gap-2 text-base">
                <input
                  type="checkbox"
                  checked={arr.includes(name)}
                  onChange={() => onChange(arr.includes(name) ? arr.filter((x) => x !== name) : [...arr, name])}
                />
                {name}
              </label>
            );
          })}
          {field.allow_other && (
            <label className="flex items-center gap-2 text-base">
              <input
                type="checkbox"
                checked={customValue !== undefined}
                onChange={(e) => onCustomChange(e.target.checked ? "" : undefined)}
              />
              Другое
              {customValue !== undefined && (
                <input
                  className="input !text-base"
                  maxLength={255}
                  placeholder="Введите свой вариант"
                  value={customValue}
                  onChange={(e) => onCustomChange(e.target.value)}
                />
              )}
            </label>
          )}
        </div>
      ) : (
        <input className="input !text-base" placeholder={field.placeholder} value={value || ""} onChange={(e) => onChange(e.target.value)} />
      )}
    </div>
  );
}

export function PublicSuccess() {
  return <PublicResult success />;
}

export function PublicFail() {
  return <PublicResult />;
}

function PublicResult({ success = false }) {
  const { id: eventId } = useParams();
  const [ev, setEv] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let alive = true;
    setEv(null);
    setError("");
    api.getPublicForm(eventId).then(({ event }) => {
      if (alive) setEv(event);
    }).catch((err) => {
      if (alive) setError(err.message_ru || "Не удалось загрузить мероприятие.");
    });
    return () => { alive = false; };
  }, [eventId]);

  if (error) {
    return (
      <PublicShell title="Мероприятие недоступно" white>
        <div role="alert" className="text-base" style={{ color: "var(--danger)" }}>{error}</div>
      </PublicShell>
    );
  }

  if (!ev) {
    return <div className="public-white min-h-screen grid place-items-center text-base" style={{ color: "var(--text-muted)", background: "var(--bg)" }}>Загрузка…</div>;
  }

  const description = success
    ? ev?.success_form_description
    : ev?.fail_form_description;

  return (
    <PublicShell
      title={ev.name}
      white
      cardLayout={success} prominentTitle={success} hint={null}
    >
      <div className={success ? "public-question-card public-success-card" : "text-center py-6"}>
        <div
          className={success ? "public-success-icon" : "w-14 h-14 rounded-full grid place-items-center mx-auto mb-4"}
          style={success
            ? { background: "var(--brand-soft)", color: "var(--brand)" }
            : { background: "var(--danger-soft)", color: "var(--danger)" }}
        >
          {success ? <Check size={32} aria-hidden="true" /> : <AlertTriangle size={26} />}
        </div>
        <h2 className={success ? "public-success-title" : "text-3xl font-extrabold mb-2"}>
          {success ? "Регистрация завершена" : "Не удалось отправить"}
        </h2>
        {description ? (
          <SafeHtml className={`prose prose-base max-w-none ${success ? "public-success-description" : ""}`} html={description} />
        ) : success ? (
          <p className="public-success-description">Спасибо! Ваша анкета успешно отправлена.</p>
        ) : (
          <p className="text-base" style={{ color: "var(--text-dim)" }}>
            Попробуйте ещё раз позднее или свяжитесь с организаторами.
          </p>
        )}
      </div>
    </PublicShell>
  );
}

export function PublicShell({ title, children, white = false, prominentTitle = false, cardLayout = false, headerContent, hint = "Заполните все обязательные поля" }) {
  return (
    <div className={`min-h-screen px-4 py-10 ${white ? "public-white" : cardLayout ? "public-card-form" : "grain"}`} style={{ background: "var(--bg)" }}>
      {!cardLayout && !white && <div
        aria-hidden
        className="fixed inset-0 pointer-events-none"
        style={{
          background:
            "radial-gradient(900px 400px at 15% -5%, var(--brand-soft), transparent 60%)",
        }}
      />}
      <div className="max-w-2xl mx-auto relative z-10">
        <div className="flex items-center gap-3 mb-6" data-testid="public-brand">
          <img
            src={churchLogo}
            alt=""
            className="w-20 h-20 shrink-0 object-contain mix-blend-multiply"
          />
          <div className="font-extrabold text-xl leading-tight">
            Московская Церковь Христа
          </div>
        </div>
        <div className={cardLayout ? "public-form-content" : "surface p-8"}>
          <div className={cardLayout ? "public-question-card public-form-header" : undefined}>
          {prominentTitle ? (
            <h1 className="text-3xl font-extrabold tracking-tight mb-6" data-testid="public-event-title">
              {title}
            </h1>
          ) : (
            <div className="text-sm mb-2 tracking-wider uppercase" style={{ color: "var(--text-muted)" }}>{title}</div>
          )}
          {cardLayout && hint && <p className="public-form-hint">{hint}</p>}
          {headerContent}
          </div>
          {children}
        </div>
        <footer className="mt-8 text-center text-xs leading-relaxed" style={{ color: "var(--text-muted)" }}>
          <p>РЕЛИГИОЗНАЯ ОРГАНИЗАЦИЯ ЕВАНГЕЛЬСКИХ ХРИСТИАН</p>
          <p>"МОСКОВСКАЯ ЦЕРКОВЬ ХРИСТА"</p>
          <p>ОГРН: 1027700504556 ИНН: 7726081027</p>
          <nav aria-label="Правовые документы" className="mt-3 flex flex-wrap justify-center gap-x-4 gap-y-2">
            <a href="https://mcoc.ru/policy-privacy" target="_blank" rel="noopener noreferrer" className="underline">
              Политика конфиденциальности
            </a>
            <a href="https://mcoc.ru/publichnaja-oferta" target="_blank" rel="noopener noreferrer" className="underline">
              Договор публичной оферты
            </a>
          </nav>
        </footer>
      </div>
    </div>
  );
}
