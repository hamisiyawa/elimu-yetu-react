import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { toast } from "react-toastify";

function ProcessWithdrawalModal({ show, withdrawal, mode, onClose, onConfirm, isSubmitting }) {

  const [value, setValue] = useState("");
  const [portalNode] = useState(() => document.createElement("div"));

  useEffect(() => {
    document.body.appendChild(portalNode);
    return () => {
      document.body.removeChild(portalNode);
    };
  }, [portalNode]);

  // Start empty every time the modal opens
  useEffect(() => {
    if (show) setValue("");
  }, [show, mode]);

  if (!show || !withdrawal) return null;

  const isPay = mode === "pay";

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(withdrawal.payoutPhone);
      toast.success("Number copied");
    } catch {
      toast.error("Couldn't copy — select the number manually");
    }
  };

  const handleConfirm = () => {
    if (!value.trim()) {
      toast.error(isPay ? "Enter the M-Pesa reference" : "Enter a reason");
      return;
    }
    onConfirm(value.trim());
  };

  return createPortal(
    <div className="custom-modal-overlay">
      <div className="custom-modal" style={{ maxWidth: "440px" }}>

        <div className="modal-header-custom">
          <h5 className="modal-title-custom">
            <i
              className={`bi ${isPay ? "bi-cash-coin" : "bi-x-circle"} me-2`}
              style={{ color: isPay ? "#198754" : "#dc3545" }}
            ></i>
            {isPay ? "Mark as Paid" : "Reject Withdrawal"}
          </h5>
          <button className="modal-close-btn" onClick={onClose}>
            <i className="bi bi-x-lg"></i>
          </button>
        </div>

        <div className="modal-body">

          <div className="withdraw-confirm-box">
            <p className="text-muted mb-1">{withdrawal.teacher?.name}</p>
            <p className="withdraw-confirm-amount">KES {withdrawal.amount.toLocaleString()}</p>

            {withdrawal.method === "mpesa" ? (
              <div className="d-flex align-items-center justify-content-center gap-2">
                <span className="withdraw-confirm-phone">{withdrawal.payoutPhone}</span>
                <button className="btn btn-sm btn-outline-secondary" onClick={handleCopy} title="Copy number">
                  <i className="bi bi-clipboard"></i>
                </button>
              </div>
            ) : (
              <p className="text-muted mb-0">
                Other method — contact them on {withdrawal.teacher?.phone}
              </p>
            )}
          </div>

          {isPay ? (
            <div className="mb-3">
              <label className="form-label">M-Pesa transaction reference</label>
              <input
                type="text"
                className="form-control"
                placeholder="e.g. SJK3L9XYZ1"
                value={value}
                onChange={(e) => setValue(e.target.value.toUpperCase())}
              />
              <small className="text-muted">
                Send the money first, then enter the code from your M-Pesa confirmation message.
              </small>
            </div>
          ) : (
            <div className="mb-3">
              <label className="form-label">Reason</label>
              <textarea
                className="form-control"
                rows="3"
                placeholder="e.g. Phone number is not registered for M-Pesa"
                value={value}
                onChange={(e) => setValue(e.target.value)}
              />
              <small className="text-muted">
                The teacher sees this, and the amount goes back to their balance.
              </small>
            </div>
          )}

          <div className="d-flex gap-2">
            <button
              type="button"
              className="btn btn-outline-secondary flex-fill"
              onClick={onClose}
              disabled={isSubmitting}
            >
              Cancel
            </button>
            <button
              type="button"
              className={`btn flex-fill ${isPay ? "btn-success" : "btn-danger"}`}
              onClick={handleConfirm}
              disabled={isSubmitting}
            >
              {isSubmitting ? "Saving..." : isPay ? "Confirm Payment" : "Reject Request"}
            </button>
          </div>

        </div>

      </div>
    </div>,
    portalNode
  );
}

export default ProcessWithdrawalModal;