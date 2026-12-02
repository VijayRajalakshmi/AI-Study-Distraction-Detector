import { CheckCircle2, AlertTriangle, X } from "lucide-react";

function Toast({ toast, onDismiss }) {
  if (!toast) return null;

  const isError = toast.type === "error";

  return (
    <div
      className={`toast-pill ${isError ? "error" : "success"}`}
      role="status"
      aria-live="polite"
    >
      {isError ? <AlertTriangle size={16} /> : <CheckCircle2 size={16} />}
      <span>{toast.message}</span>
      <button
        type="button"
        className="toast-close"
        onClick={onDismiss}
        aria-label="Dismiss notification"
      >
        <X size={14} />
      </button>
    </div>
  );
}

export default Toast;
