"use client";
import { semesterLimit } from "@/lib/model";
import { X, ChevronRight } from "lucide-react";
import { useEffect, useRef } from "react";
export function Logo() {
  return (
    <div className="logo">
      <img width={40} height={40} src="/mark.svg" alt="" />
      PointUp <span>KTU</span>
    </div>
  );
}
export function Setup({ missing }: { missing?: string[] } = {}) {
  return (
    <main className="center">
      <section className="glass pane stack">
        <Logo />
        <h1>Connect your project</h1>
        <p>
          Set the Appwrite project, server API key and site URL in the hosting environment. See the setup guide in README.md.
        </p>
        {!!missing?.length && (
          <div className="notice stack">
            <b>Missing configuration</b>
            {missing.map((item) => (
              <p key={item} className="hint">
                {item}
              </p>
            ))}
          </div>
        )}
      </section>
    </main>
  );
}
export function Modal({
  title,
  close,
  children,
}: {
  title: string;
  close: () => void;
  children: React.ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const d = ref.current!;
    d.showModal();
    return () => d.close();
  }, []);
  return (
    <dialog
      ref={ref}
      onCancel={close}
      aria-label={title}
      onClick={(e) => {
        if (e.target === ref.current) close();
      }}
    >
      <div className="pane stack">
        <div className="between">
          <h2>{title}</h2>
          <button aria-label="Close" className="circle" onClick={close}>
            <X />
          </button>
        </div>
        {children}
      </div>
    </dialog>
  );
}
export function Field({
  label,
  value,
  onChange,
  ...props
}: {
  label: string;
  value: string | number;
  onChange: (s: string) => void;
} & Omit<React.InputHTMLAttributes<HTMLInputElement>, "onChange" | "value">) {
  return (
    <label>
      {label}
      <input
        {...props}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      />
    </label>
  );
}
export function Select({
  label,
  value,
  onChange,
  options,
  empty,
}: {
  label: string;
  value: string | number;
  onChange: (s: string) => void;
  options: (string | number | [string, string])[];
  empty?: string;
}) {
  return (
    <label>
      {label}
      <select
        aria-label={label}
        value={value}
        onChange={(e) => onChange(e.target.value)}
      >
        {empty !== undefined && <option value="">{empty}</option>}
        {options.map((x) =>
          Array.isArray(x) ? (
            <option key={x[0]} value={x[0]}>
              {x[1]}
            </option>
          ) : (
            <option key={x}>{x}</option>
          ),
        )}
      </select>
    </label>
  );
}
export function Check({
  checked,
  onChange,
  children,
}: {
  checked: boolean;
  onChange: (x: boolean) => void;
  children: React.ReactNode;
}) {
  return (
    <label className="check">
      <input
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      {children}
    </label>
  );
}
export function LinkButton({
  onClick,
  children,
}: {
  onClick: () => void;
  children: React.ReactNode;
}) {
  return (
    <button className="link" onClick={onClick}>
      {children}
      <ChevronRight size={15} />
    </button>
  );
}
export const semesters = (programme: string) =>
  Array.from({ length: semesterLimit(programme) }, (_, i): [string, string] => [
    String(i + 1),
    "S" + (i + 1),
  ]);
export const dateText = (d: string) =>
  d
    ? new Date(d + "T00:00:00").toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      })
    : "Undated";
