import React, { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import * as api from "../mock/api";
import { PublicShell } from "./PublicForm";
import { isPhone, nspkUrl, redirectToNspk } from "../lib/donationNavigation";

export default function Donation({ resultOnly = false }) {
  const { regId } = useParams();
  const navigate = useNavigate();
  const [result, setResult] = useState(null);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true, timer;
    const load = async (poll = false) => {
      setBusy(true);
      let keepPolling = true;
      try {
        // Only the initial checkout may prepare a payment. Polls read the database.
        const response = await api.getDonation(regId, resultOnly || poll);
        if (!alive) return;
        if (response.payment_url) response.payment_url = nspkUrl(response.payment_url);
        setError(false);
        setResult(response);
        if (response.success_url) {
          keepPolling = false;
          navigate(response.success_url, { replace: true });
          return;
        }
        if (!resultOnly && response.payment_url && isPhone()) {
          keepPolling = false;
          redirectToNspk(response.payment_url);
          return;
        }
        keepPolling = !["failed", "refunded", "partially_refunded", "not_required"].includes(response.status);
      } catch {
        if (alive) setError(true);
      } finally {
        if (alive) {
          setBusy(false);
          if (keepPolling) timer = setTimeout(() => load(true), 5000);
        }
      }
    };
    load();
    return () => { alive = false; clearTimeout(timer); };
  }, [regId, resultOnly, navigate]);

  const uncertain = result?.status === "creation_unknown" || result?.status === "review";
  const qrReady = !resultOnly && result?.status === "pending" && result?.payment_url && result?.qr_image_url;
  const message = result?.status === "creating" ? "Готовим ссылку для пожертвования…" :
    result?.status === "not_required" ? "Для этой регистрации пожертвование не предусмотрено." :
    result?.status === "refunded" ? "Пожертвование возвращено." :
    result?.status === "partially_refunded" ? "Пожертвование частично возвращено." :
    result?.code === "QR_EXPIRED" ? "Срок действия QR-кода истёк." : "";
  const canContinue = result && !resultOnly && !uncertain && !qrReady &&
    !["creating", "paid", "not_required", "refunded", "partially_refunded"].includes(result.status);
  const recoveryUrl = new URL(`/donation-link/${encodeURIComponent(regId)}`, window.location.origin).href;
  return <PublicShell title="Пожертвование" prominentTitle hint="" white>
    {busy && !result && <p>Проверяем поступление…</p>}
    {result && <div className="space-y-4 mb-5" aria-live="polite">
      {message && <p>{message}</p>}
      {result.code === "VTB_NOT_CONFIGURED" && <p>Возможность совершить пожертвование пока не настроена. Попробуйте позже.</p>}
      {qrReady && <div className="space-y-4 text-center">
        <p>Отсканируйте QR-код камерой телефона или в приложении банка.</p>
        <img src={result.qr_image_url} alt="QR-код для пожертвования через СБП" width="280" height="280"
          className="mx-auto" style={{ background: "white", maxWidth: "100%" }} />
        <p>После совершения пожертвования системе потребуется несколько минут, чтобы получить подтверждение от банка. Страница обновится автоматически после получения подтверждения, либо вы можете обновить ее самостоятельно.</p>
      </div>}
    </div>}
    {(error || uncertain || canContinue) && <div className="space-y-3" role={error ? "alert" : undefined} aria-live="polite">
      <p>Сейчас не можем завершить Вашу регистрацию. Сохраните ссылку для завершения регистрации. Перейдите по ней через некоторое время.</p>
      <a href={recoveryUrl} className="break-all underline" style={{ color: "var(--brand)" }}>{recoveryUrl}</a>
    </div>}
  </PublicShell>;
}
