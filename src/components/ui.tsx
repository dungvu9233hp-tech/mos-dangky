import Link from "next/link";
import clsx from "clsx";
import type { ComponentProps, ReactNode } from "react";

type Tone = "ok" | "warn" | "danger" | "muted" | "info";

const TONE: Record<Tone, string> = {
  ok: "bg-ok-50 text-ok border-ok/20",
  warn: "bg-warn-50 text-warn border-warn/20",
  danger: "bg-danger-50 text-danger border-danger/20",
  info: "bg-info-50 text-info border-info/20",
  muted: "bg-[#f0f2f5] text-ink-2 border-line",
};

export function Badge({ tone = "muted", children, className }: { tone?: Tone; children: ReactNode; className?: string }) {
  return (
    <span
      className={clsx(
        "inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-semibold whitespace-nowrap",
        TONE[tone],
        className,
      )}
    >
      {children}
    </span>
  );
}

type Variant = "primary" | "secondary" | "danger" | "ghost";
const VARIANT: Record<Variant, string> = {
  primary: "bg-bk-red text-white hover:bg-bk-red-dark border-bk-red",
  secondary: "bg-white text-ink hover:bg-[#f6f8fa] border-line",
  danger: "bg-white text-danger hover:bg-danger-50 border-danger/40",
  ghost: "bg-transparent text-ink-2 hover:bg-[#f0f2f5] border-transparent",
};
const SIZE = { sm: "h-8 px-3 text-sm", md: "h-10 px-4 text-sm", lg: "h-12 px-6 text-base" };

export function buttonClass(variant: Variant = "primary", size: keyof typeof SIZE = "md", className?: string) {
  return clsx(
    "inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-bk)] border font-semibold transition-colors",
    "disabled:opacity-50 disabled:cursor-not-allowed",
    VARIANT[variant],
    SIZE[size],
    className,
  );
}

export function Button({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<"button"> & { variant?: Variant; size?: keyof typeof SIZE }) {
  return <button {...props} className={buttonClass(variant, size, className)} />;
}

export function LinkButton({
  variant = "primary",
  size = "md",
  className,
  ...props
}: ComponentProps<typeof Link> & { variant?: Variant; size?: keyof typeof SIZE }) {
  return <Link {...props} className={buttonClass(variant, size, className)} />;
}

export function Card({ title, actions, children, className }: { title?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  return (
    <section className={clsx("rounded-[var(--radius-bk)] border border-line bg-white", className)}>
      {(title || actions) && (
        <header className="flex items-center justify-between gap-3 border-b border-line-soft px-4 py-3">
          <h2 className="text-[15px] font-semibold">{title}</h2>
          {actions}
        </header>
      )}
      <div className="p-4">{children}</div>
    </section>
  );
}

export function PageHeader({ title, description, actions }: { title: ReactNode; description?: ReactNode; actions?: ReactNode }) {
  return (
    <div className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-bold tracking-tight sm:text-2xl">{title}</h1>
        {description && <p className="mt-1 text-sm text-ink-2">{description}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </div>
  );
}

export function Alert({ tone = "info", title, children }: { tone?: Tone; title?: ReactNode; children?: ReactNode }) {
  return (
    <div role={tone === "danger" ? "alert" : "status"} className={clsx("rounded-[var(--radius-bk)] border px-4 py-3 text-sm", TONE[tone])}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={clsx(title && "mt-1", "text-ink")}>{children}</div>}
    </div>
  );
}

export function Field({
  label,
  htmlFor,
  error,
  hint,
  required,
  children,
  className,
}: {
  label: ReactNode;
  htmlFor?: string;
  error?: string;
  hint?: ReactNode;
  required?: boolean;
  children: ReactNode;
  className?: string;
}) {
  return (
    <div className={clsx("flex flex-col gap-1", className)}>
      <label htmlFor={htmlFor} className="text-sm font-medium">
        {label}
        {required && <span className="text-bk-red"> *</span>}
      </label>
      {children}
      {error ? (
        <p className="text-xs text-danger" id={htmlFor ? `${htmlFor}-error` : undefined}>
          {error}
        </p>
      ) : hint ? (
        <p className="text-xs text-ink-2">{hint}</p>
      ) : null}
    </div>
  );
}

const inputBase =
  "h-10 w-full rounded-[var(--radius-bk)] border border-line bg-white px-3 text-sm text-ink placeholder:text-ink-2/60 " +
  "focus:border-bk-red focus:outline-none focus:ring-2 focus:ring-bk-red/15 disabled:bg-[#f6f8fa] disabled:text-ink-2";

export function Input({ className, invalid, ...props }: ComponentProps<"input"> & { invalid?: boolean }) {
  return <input {...props} aria-invalid={invalid || undefined} className={clsx(inputBase, invalid && "border-danger", className)} />;
}

export function Select({ className, invalid, ...props }: ComponentProps<"select"> & { invalid?: boolean }) {
  return <select {...props} aria-invalid={invalid || undefined} className={clsx(inputBase, "pr-8", invalid && "border-danger", className)} />;
}

export function Textarea({ className, ...props }: ComponentProps<"textarea">) {
  return <textarea {...props} className={clsx(inputBase, "h-auto min-h-24 py-2", className)} />;
}

export function EmptyState({ title, children }: { title: ReactNode; children?: ReactNode }) {
  return (
    <div className="rounded-[var(--radius-bk)] border border-dashed border-line bg-white px-6 py-10 text-center">
      <p className="font-semibold">{title}</p>
      {children && <div className="mt-2 text-sm text-ink-2">{children}</div>}
    </div>
  );
}

export function Stat({ label, value, hint, tone }: { label: string; value: ReactNode; hint?: ReactNode; tone?: Tone }) {
  return (
    <div className="rounded-[var(--radius-bk)] border border-line bg-white px-4 py-3">
      <p className="text-xs font-medium text-ink-2">{label}</p>
      <p className={clsx("mt-1 text-2xl font-bold tabular-nums", tone === "danger" && "text-danger", tone === "warn" && "text-warn", tone === "ok" && "text-ok")}>
        {value}
      </p>
      {hint && <p className="mt-0.5 text-xs text-ink-2">{hint}</p>}
    </div>
  );
}

export function TableWrap({ children }: { children: ReactNode }) {
  return <div className="overflow-x-auto rounded-[var(--radius-bk)] border border-line bg-white">{children}</div>;
}

export function Skeleton({ className }: { className?: string }) {
  return <div className={clsx("animate-pulse rounded bg-line-soft", className)} />;
}
