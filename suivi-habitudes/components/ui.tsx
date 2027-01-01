"use client";
import { useActionState, useEffect, useRef, type ReactNode } from "react";
import { useFormStatus } from "react-dom";
import type { FormState } from "@/app/actions/auth";

const P: Record<string, ReactNode> = {
  check: <path d="m5 12.5 4.5 4.5L19 7.5" />, plus: <path d="M12 5v14M5 12h14" />, minus: <path d="M5 12h14" />, left: <path d="m14.5 5-7 7 7 7" />, right: <path d="m9.5 5 7 7-7 7" />,
  gear: <><path d="M4 7h9M18.500 7H20M4 17h2.500M12 17h8" /><circle cx="15.800" cy="7" r="2.600" /><circle cx="9.200" cy="17" r="2.600" /></>,
  today: <><circle cx="12" cy="12" r="8.5" /><path d="m8.5 12.2 2.5 2.5 4.5-5" /></>, year: <path d="M4 7h16M4 12h11M4 17h7" />,
  cairn: <><rect x="4" y="15.5" width="16" height="5" rx="2.5" /><rect x="6.5" y="9.5" width="11" height="4.5" rx="2.25" /><rect x="9" y="4" width="6" height="4" rx="2" /></>,
  stats: <path d="M5 20v-6M12 20V5M19 20v-9" />, journal: <path d="M6 4h12v16H6zM9.5 9h5M9.5 13h5" />, close: <path d="m6 6 12 12M18 6 6 18" />, share: <path d="M12 15V4M8 7.5 12 4l4 3.5M5 13v6h14v-6" />,
  lock: <><rect x="5" y="11" width="14" height="9" rx="2" /><path d="M8 11V8a4 4 0 0 1 8 0v3" /></>, up: <path d="m6 14.5 6-6 6 6" />, down: <path d="m6 9.5 6 6 6-6" />,
  m1: <path d="M6.5 13a4 4 0 0 1 .6-7.9 5 5 0 0 1 9.6 1.1A3.5 3.5 0 0 1 17 13M13 11l-3 5h4l-3 5" />, m2: <path d="M6.5 14a4 4 0 0 1 .6-7.9 5 5 0 0 1 9.6 1.1A3.5 3.5 0 0 1 17 14zM8 17.5 7 20M12.5 17.5l-1 2.5M17 17.5 16 20" />,
  m3: <path d="M7 18a4.5 4.5 0 0 1 .6-9 5.5 5.5 0 0 1 10.5 1.3A4 4 0 0 1 17.500 18z" />, m4: <path d="M8 20a3.800 3.800 0 0 1 .5-7.600 4.600 4.600 0 0 1 8.800 1.100A3.300 3.300 0 0 1 17 20zM6 9.500A4 4 0 0 1 13.500 8M9.500 2.500v1.500M3.700 5.200l1 1M15.300 5.200l-1 1M2.500 11H4" />,
  m5: <><circle cx="12" cy="12" r="4.500" /><path d="M12 2.500v2M12 19.500v2M2.500 12h2M19.500 12h2M5.300 5.300l1.400 1.400M17.300 17.300l1.400 1.400M5.300 18.700l1.400-1.400M17.300 6.700l1.400-1.400" /></>,
};
export const Icon = ({ n, size = 22 }: { n: string; size?: number }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">{P[n]}</svg>
);

export function Modal({ open, onClose, label, children, className = "" }: { open: boolean; onClose: () => void; label: string; children: ReactNode; className?: string }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current!; if (open && !d.open) d.showModal(); if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} aria-label={label} className={`modal ${className}`} onClose={onClose} onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      {open ? <div className="modal-in">{children}</div> : null}
    </dialog>
  );
}

export function Submit({ children, className = "btn", disabled }: { children: ReactNode; className?: string; disabled?: boolean }) {
  const { pending } = useFormStatus();
  return <button className={className} disabled={pending || disabled} aria-busy={pending}>{pending ? "Un instant…" : children}</button>;
}

/** Formulaire branché sur une action serveur, avec son message de retour. */
export function ActionForm({ action, children, submit, className = "stack", btn, onOk }: { action: (s: FormState, f: FormData) => Promise<FormState>; children?: ReactNode; submit: ReactNode; className?: string; btn?: string; onOk?: () => void }) {
  const [state, run] = useActionState(action, undefined);
  const cb = useRef(onOk);
  useEffect(() => { cb.current = onOk; });
  useEffect(() => { if (state?.ok) cb.current?.(); }, [state]);
  return (
    <form action={run} className={className}>
      {children}
      <p className={state?.error ? "msg bad" : "msg good"} role={state?.error ? "alert" : "status"}>{state?.error ?? state?.ok ?? ""}</p>
      <Submit className={btn}>{submit}</Submit>
    </form>
  );
}
export function Field({ label, hint, ...p }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label className="field"><span>{label}</span><input {...p} />{hint ? <small>{hint}</small> : null}</label>;
}
export function Switch({ label, hint, checked, onChange }: { label: string; hint?: string; checked: boolean; onChange: (v: boolean) => void }) {
  return <label className="switch"><span><b>{label}</b>{hint ? <small>{hint}</small> : null}</span><input type="checkbox" role="switch" checked={checked} onChange={(e) => onChange(e.target.checked)} /></label>;
}
