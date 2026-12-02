import { cn } from "@/lib/utils";
import { STATUS, RISK } from "./lib";

export const PageHeader = ({ title, description, actions }) => (
  <div className="flex flex-wrap items-end justify-between gap-3 mb-6">
    <div className="min-w-0">
      <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
      {description ? <p className="text-sm text-muted-foreground mt-1 max-w-2xl">{description}</p> : null}
    </div>
    {actions ? <div className="flex items-center gap-2">{actions}</div> : null}
  </div>
);

export const Panel = ({ title, action, children, className, flush }) => (
  <section className={cn("rounded-xl border bg-card text-card-foreground", className)}>
    {title ? (
      <div className="flex items-center justify-between px-5 py-3.5 border-b">
        <h2 className="text-sm font-semibold">{title}</h2>{action}
      </div>
    ) : null}
    <div className={flush ? "" : "p-5"}>{children}</div>
  </section>
);

export const Stat = ({ label, value, hint, tone }) => (
  <div className="rounded-xl border bg-card p-5">
    <p className="text-sm text-muted-foreground">{label}</p>
    <p className={cn("text-3xl font-semibold tracking-tight mt-1 tabular-nums", tone === "alert" && value > 0 && "text-red-600 dark:text-red-400")}>{value}</p>
    {hint ? <p className="text-xs text-muted-foreground mt-1">{hint}</p> : null}
  </div>
);

// A coloured dot and plain text, never a pill.
export const Dot = ({ color, label }) => (
  <span className="inline-flex items-center gap-2 text-sm"><span className={cn("h-2 w-2 rounded-full", color)} />{label}</span>
);
export const StatusDot = ({ status }) => { const [l, c] = STATUS[status] || [status, "bg-zinc-400"]; return <Dot color={c} label={l} />; };
export const RiskDot = ({ level }) => { const [l, c] = RISK[level] || ["—", "bg-zinc-300"]; return <Dot color={c} label={l} />; };

export const Empty = ({ title, hint }) => (
  <div className="py-14 text-center"><p className="font-medium">{title}</p>{hint ? <p className="text-sm text-muted-foreground mt-1">{hint}</p> : null}</div>
);
export const Loading = () => <div className="py-14 flex justify-center"><div className="h-6 w-6 rounded-full border-2 border-primary/20 border-t-primary animate-spin" /></div>;
