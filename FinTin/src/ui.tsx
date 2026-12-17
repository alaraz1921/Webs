import {
  useEffect,
  useId,
  useRef,
  useState,
  type FormEvent,
  type ReactNode,
} from "react";
import { Check, Trash2, X } from "lucide-react";

export function Field({
  label,
  children,
}: {
  label: string;
  children: ReactNode;
}) {
  return (
    <label className="field">
      <span>{label}</span>
      {children}
    </label>
  );
}
export function Empty({ children }: { children: ReactNode }) {
  return <div className="empty">{children}</div>;
}
export function Panel({
  title,
  children,
  actions,
  className,
}: {
  title: string;
  children: ReactNode;
  actions?: ReactNode;
  className?: string;
}) {
  return (
    <section className={className ? `panel ${className}` : "panel"}>
      {actions ? (
        <div className="panel-heading">
          <h2>{title}</h2>
          {actions}
        </div>
      ) : (
        <h2>{title}</h2>
      )}
      {children}
    </section>
  );
}
export function ErrorBox({ error }: { error: string }) {
  return error ? (
    <div className="error" role="alert">
      {error}
    </div>
  ) : null;
}
export function Form({
  onSave,
  children,
  button = "Guardar",
  onCancel,
  onBusyChange,
}: {
  onSave: (data: FormData) => Promise<void>;
  children: ReactNode;
  button?: string;
  onCancel?: () => void;
  onBusyChange?: (busy: boolean) => void;
}) {
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const form = e.currentTarget;
    setError("");
    setBusy(true);
    onBusyChange?.(true);
    try {
      await onSave(new FormData(form));
      if (form.isConnected) form.reset();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      onBusyChange?.(false);
    }
  }
  return (
    <form onSubmit={submit}>
      <fieldset disabled={busy}>{children}</fieldset>
      <ErrorBox error={error} />
      <button className="primary" disabled={busy}>
        {busy ? "Guardando…" : button}
      </button>
      {onCancel && (
        <button type="button" disabled={busy} onClick={onCancel}>
          Cancelar
        </button>
      )}
    </form>
  );
}
export const text = (d: FormData, k: string) => String(d.get(k) || "").trim();
export function ConfirmDelete({
  onDelete,
  compact = false,
}: {
  onDelete: () => Promise<void>;
  compact?: boolean;
}) {
  const [ask, setAsk] = useState(false),
    [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  return (
    <>
      <button
        type="button"
        className={compact ? "danger contract-icon" : "danger"}
        aria-label={
          compact ? (ask ? "Confirmar eliminación" : "Eliminar") : undefined
        }
        title={
          compact ? (ask ? "Confirmar eliminación" : "Eliminar") : undefined
        }
        disabled={busy}
        onClick={async () => {
          if (!ask) {
            setAsk(true);
            return;
          }
          setBusy(true);
          try {
            await onDelete();
          } catch (e) {
            setError((e as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        {compact ? (
          ask ? (
            <Check size={14} aria-hidden="true" />
          ) : (
            <Trash2 size={14} aria-hidden="true" />
          )
        ) : ask ? (
          "Confirmar eliminación"
        ) : (
          "Eliminar"
        )}
      </button>
      {ask && (
        <button
          type="button"
          className={compact ? "contract-icon" : undefined}
          aria-label={compact ? "Cancelar eliminación" : undefined}
          title={compact ? "Cancelar eliminación" : undefined}
          disabled={busy}
          onClick={() => setAsk(false)}
        >
          {compact ? <X size={14} aria-hidden="true" /> : "Cancelar"}
        </button>
      )}
      <ErrorBox error={error} />
    </>
  );
}

export function Modal({
  title,
  children,
  onClose,
  busy = false,
}: {
  title: string;
  children: ReactNode;
  onClose: () => void;
  busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  useEffect(() => {
    const dialog = ref.current!;
    const previous = document.activeElement as HTMLElement | null;
    const overflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    dialog.showModal();
    const initialInput = dialog.querySelector<HTMLInputElement>(
      "input[data-initial-focus]",
    );
    initialInput?.focus();
    initialInput?.select();
    return () => {
      dialog.close();
      document.body.style.overflow = overflow;
      previous?.focus();
    };
  }, []);
  return (
    <dialog
      ref={ref}
      className="settings-dialog"
      aria-labelledby={titleId}
      onCancel={(event) => {
        event.preventDefault();
        if (!busy) onClose();
      }}
    >
      <div className="panel-heading">
        <h2 id={titleId}>{title}</h2>
        <button
          type="button"
          disabled={busy}
          onClick={onClose}
          aria-label="Cerrar ventana"
        >
          Cerrar
        </button>
      </div>
      {children}
    </dialog>
  );
}
