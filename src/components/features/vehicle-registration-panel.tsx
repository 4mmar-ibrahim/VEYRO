"use client";

import { useEffect, useState } from "react";
import { LockKeyhole } from "lucide-react";
import { ConfirmDialog } from "@/components/shared/confirm-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { veyroHttpRequest } from "@/lib/data/http-client";
import { DataLayerError } from "@/lib/data/rules";
import type { Locale } from "@/types/veyro";

interface Registration {
  number: string;
  authority?: string;
  issuedOn?: string;
  expiresOn: string;
}

const empty = { number: "", authority: "", issuedOn: "", expiresOn: "" };

export function VehicleRegistrationPanel({ vehicleId, locale }: { vehicleId: string; locale: Locale }) {
  const [open, setOpen] = useState(false);
  const ar = locale === "ar";
  return <section className="space-y-3 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 sm:p-5">
    <div className="flex flex-wrap items-start justify-between gap-3">
      <div>
        <h2 className="flex items-center gap-2 font-extrabold"><LockKeyhole className="size-4" aria-hidden />{ar ? "رخصة العربية" : "Vehicle license"}</h2>
        <p className="mt-1 text-sm text-[var(--text-secondary)]">{ar ? "البيانات دي خاصة بحسابك." : "These details are private to your account."}</p>
      </div>
      <Button type="button" size="sm" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? (ar ? "إخفاء" : "Hide") : (ar ? "عرض أو تعديل الرخصة" : "View or edit license")}
      </Button>
    </div>
    {open && <RegistrationForm key={vehicleId} vehicleId={vehicleId} locale={locale} />}
  </section>;
}

function RegistrationForm({ vehicleId, locale }: { vehicleId: string; locale: Locale }) {
  const ar = locale === "ar";
  const path = "/driver/vehicles/" + encodeURIComponent(vehicleId) + "/registration";
  const [fields, setFields] = useState(empty);
  const [saved, setSaved] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [status, setStatus] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    void veyroHttpRequest<{ registration: Registration | null }>(path, { cache: "no-store", signal: controller.signal })
      .then(({ registration }) => {
        if (controller.signal.aborted) return;
        setFields(registration ? { ...empty, ...registration } : empty);
        setSaved(Boolean(registration));
        setLoaded(true);
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(ar ? "تعذر تحميل بيانات الرخصة." : "Could not load the license details.");
      });
    return () => controller.abort();
  }, [ar, attempt, path]);

  async function change(method: "PUT" | "DELETE") {
    setBusy(true);
    setError("");
    setStatus("");
    try {
      const { registration } = await veyroHttpRequest<{ registration: Registration | null }>(path, {
        method, cache: "no-store",
        ...(method === "PUT" ? { body: JSON.stringify({
          ...fields, authority: fields.authority || undefined, issuedOn: fields.issuedOn || undefined,
        }) } : {}),
      });
      setFields(registration ? { ...empty, ...registration } : empty);
      setSaved(Boolean(registration));
      setConfirm(false);
      setStatus(method === "PUT" ? (ar ? "تم حفظ الرخصة." : "License saved.") : (ar ? "تم حذف بيانات الرخصة." : "License details deleted."));
    } catch (cause) {
      setError(cause instanceof DataLayerError ? cause.localizedMessage[locale] :
        (ar ? "تعذر تحديث بيانات الرخصة." : "Could not update the license details."));
      setConfirm(false);
    } finally {
      setBusy(false);
    }
  }

  return <div className="space-y-3 border-t border-[var(--border-subtle)] pt-3">
    {error && <p role="alert" className="text-sm text-[var(--status-critical-text)]">{error}</p>}
    {status && <p role="status" className="text-sm">{status}</p>}
    {!loaded ? (error ? <Button type="button" variant="outline" onClick={() => { setError(""); setAttempt(attempt + 1); }}>{ar ? "حاول تاني" : "Retry"}</Button> :
      <p role="status" className="text-sm">{ar ? "جاري التحميل…" : "Loading…"}</p>) :
      <form autoComplete="off" className="space-y-4" onSubmit={(event) => { event.preventDefault(); void change("PUT"); }}>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-medium">{ar ? "رقم الرخصة" : "License number"}
            <Input required maxLength={100} value={fields.number} onChange={(event) => setFields({ ...fields, number: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{ar ? "وحدة المرور (اختياري)" : "Issuing authority (optional)"}
            <Input maxLength={120} value={fields.authority} onChange={(event) => setFields({ ...fields, authority: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{ar ? "تاريخ الإصدار (اختياري)" : "Issue date (optional)"}
            <Input type="date" value={fields.issuedOn} max={fields.expiresOn || undefined} onChange={(event) => setFields({ ...fields, issuedOn: event.target.value })} />
          </label>
          <label className="grid gap-1 text-sm font-medium">{ar ? "تاريخ الانتهاء" : "Expiry date"}
            <Input type="date" required value={fields.expiresOn} min={fields.issuedOn || undefined} onChange={(event) => setFields({ ...fields, expiresOn: event.target.value })} />
          </label>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button type="submit" disabled={busy}>{ar ? "حفظ الرخصة" : "Save license"}</Button>
          {saved && <Button type="button" variant="outline" disabled={busy} onClick={() => setConfirm(true)}>{ar ? "حذف بيانات الرخصة" : "Delete license details"}</Button>}
        </div>
      </form>}
    <ConfirmDialog open={confirm} onOpenChange={setConfirm} destructive isPending={busy}
      title={ar ? "حذف بيانات الرخصة؟" : "Delete license details?"}
      description={ar ? "هتتمسح بيانات الرخصة المحفوظة للعربية دي." : "The saved license details for this vehicle will be deleted."}
      confirmLabel={ar ? "حذف" : "Delete"} cancelLabel={ar ? "إلغاء" : "Cancel"}
      onConfirm={() => change("DELETE")} />
  </div>;
}
