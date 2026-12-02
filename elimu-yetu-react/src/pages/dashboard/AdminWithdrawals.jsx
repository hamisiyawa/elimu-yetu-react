import { useState, useEffect, useRef } from "react";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { fetchAllWithdrawals, processWithdrawal } from "../../services/earningsService";
import ProcessWithdrawalModal from "../../components/dashboard/ProcessWithdrawalModal";

const STATUS_BADGE = {
  pending:   { className: "bg-warning text-dark", label: "Pending" },
  completed: { className: "bg-success",           label: "Paid" },
  rejected:  { className: "bg-danger",            label: "Rejected" },
};

const detailText = (w) => {
  if (w.status === "completed") return `Ref: ${w.payoutRef}`;
  if (w.status === "rejected")  return w.rejectionReason;
  return "";
};

function AdminWithdrawals() {
  const { token } = useAuth();

  const [withdrawals,  setWithdrawals]  = useState([]);
  const [pendingCount, setPendingCount] = useState(0);
  const [isLoading,    setIsLoading]    = useState(true);
  const [error,        setError]        = useState(null);
  const [page,         setPage]         = useState(1);
  const [totalPages,   setTotalPages]   = useState(1);
  const [status,       setStatus]       = useState("pending");

  const [target,       setTarget]       = useState(null); // { withdrawal, mode }
  const [isSubmitting, setIsSubmitting] = useState(false);

  const latestRequest = useRef(0);

  const loadWithdrawals = async () => {
    const requestId = ++latestRequest.current;
    setIsLoading(true);
    setError(null);
    try {
      const data = await fetchAllWithdrawals(token, { status, page });
      if (requestId !== latestRequest.current) return; // Ignore if a newer request has been made
      setWithdrawals(data.withdrawals);
      setPendingCount(data.pendingCount);
      setTotalPages(data.totalPages);
    } catch (err) {
      setError(err.message);
    } finally {
      if (requestId === latestRequest.current) {
        setIsLoading(false);
      }
    }
  };

  useEffect(() => {
    if (token) loadWithdrawals();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [token, status, page]);

  const changeStatus = (next) => {
    setStatus(next);
    setPage(1);
  };

  const handleConfirm = async (value) => {
    const { withdrawal, mode } = target;
    setIsSubmitting(true);

    try {
      const data = await processWithdrawal(
        token,
        withdrawal._id,
        mode === "pay"
          ? { status: "completed", payoutRef: value }
          : { status: "rejected", reason: value }
      );
      toast.success(data.message);
      setTarget(null);

      // If that was the last item on this page, step back one page
      if (withdrawals.length === 1 && page > 1) setPage((p) => p - 1);
      else loadWithdrawals();
    } catch (err) {
      toast.error(err.message);
    } finally {
      setIsSubmitting(false);
    }
  };

  const tabs = [
    { value: "pending",   label: `Pending${pendingCount ? ` (${pendingCount})` : ""}` },
    { value: "completed", label: "Paid" },
    { value: "rejected",  label: "Rejected" },
    { value: "",          label: "All" },
  ];

  const payTo = (w) => (w.method === "mpesa" ? w.payoutPhone : "Other — contact teacher");

  const renderActions = ( w ) => (
    <div className="d-flex gap-2 justify-content-end">
      <button
        className="btn btn-sm btn-outline-success"
        onClick={() => setTarget({ withdrawal: w, mode: "pay" })}
        title="Mark as paid"
      >
        <i className="bi bi-check2-circle"></i>
      </button>
      <button
        className="btn btn-sm btn-outline-danger"
        onClick={() => setTarget({ withdrawal: w, mode: "reject" })}
        title="Reject"
      >
        <i className="bi bi-x-circle"></i>
      </button>
    </div>
  );

  return (
    <div>

      <div className="mb-4">
        <h3 className="fw-bold mb-1">Withdrawals</h3>
        <p className="text-muted mb-0">
          Send each payout from your M-Pesa account, then record the reference here.
        </p>
      </div>

      <div className="earnings-tabs">
        {tabs.map((t) => (
          <button
            key={t.label}
            className={`earnings-tab ${status === t.value ? "active" : ""}`}
            onClick={() => changeStatus(t.value)}
          >
            {t.label}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="text-center py-5">
          <div className="spinner-border text-warning" role="status"></div>
        </div>
      )}

      {error && !isLoading && (
        <div className="alert alert-danger">
          {error}
          <button className="btn btn-sm btn-outline-danger ms-2" onClick={loadWithdrawals}>Retry</button>
        </div>
      )}

      {!isLoading && !error && withdrawals.length === 0 && (
        <div className="earnings-empty-state">
          <i className="bi bi-wallet2"></i>
          <p className="fw-semibold mb-1">Nothing here</p>
          <p className="text-muted">No withdrawal requests in this view.</p>
        </div>
      )}

      {!isLoading && !error && withdrawals.length > 0 && (
        <>
          {/* DESKTOP TABLE */}
          <div className="table-responsive dashboard-table d-none d-md-block">
            <table className="table align-middle">
              <thead>
                <tr>
                  <th>Teacher</th>
                  <th>Pay to</th>
                  <th>Requested</th>
                  <th>Status</th>
                  <th className="text-end">Amount</th>
                  <th className="text-end">Actions</th>
                </tr>
              </thead>
              <tbody>
                {withdrawals.map((w) => {
                  const badge = STATUS_BADGE[w.status] || { className: "bg-secondary", label: w.status };
                  return (
                    <tr key={w._id}>
                      <td>
                        {w.teacher?.name || "Deleted user"}
                        <div className="text-muted" style={{ fontSize: "0.8rem" }}>
                          {w.teacher?.phone}
                        </div>
                      </td>
                      <td>{payTo(w)}</td>
                      <td>{new Date(w.createdAt).toLocaleDateString()}</td>
                      <td>
                        <span className={`badge ${badge.className}`}>{badge.label}</span>
                        {detailText(w) && (
                          <div className="text-muted" style={{ fontSize: "0.75rem" }}>
                            {detailText(w)}
                          </div>
                        )}
                      </td>
                      <td className="text-end fw-semibold">KES {w.amount.toLocaleString()}</td>
                      <td className="text-end">
                        {w.status === "pending" ? renderActions(w) : "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {/* MOBILE CARDS */}
          <div className="d-md-none mobile-users-list">
            {withdrawals.map((w) => {
              const badge = STATUS_BADGE[w.status] || { className: "bg-secondary", label: w.status };
              return (
                <div key={w._id} className="mobile-user-card">
                  <div className="mobile-user-card-top">
                    <div style={{ minWidth: 0 }}>
                      <p className="mobile-card-subject mb-1">{w.teacher?.name || "Deleted user"}</p>
                      <p className="mobile-card-level mb-0">{payTo(w)}</p>
                    </div>
                    <span className={`badge ${badge.className}`} style={{ flexShrink: 0 }}>
                      {badge.label}
                    </span>
                  </div>
                  <div className="mobile-user-card-bottom">
                    <div>
                      <div className="fw-semibold">KES {w.amount.toLocaleString()}</div>
                      <div className="text-muted" style={{ fontSize: "0.75rem" }}>
                        {new Date(w.createdAt).toLocaleDateString()}
                        {detailText(w) && ` · ${detailText(w)}`}
                      </div>
                    </div>
                    {w.status === "pending" && <ActionButtons w={w} />}
                  </div>
                </div>
              );
            })}
          </div>
        </>
      )}

      {!isLoading && totalPages > 1 && (
        <div className="d-flex justify-content-center gap-2 mt-4">
          <button className="page-btn" disabled={page === 1} onClick={() => setPage((p) => p - 1)}>
            Prev
          </button>
          <span className="align-self-center text-muted">Page {page} of {totalPages}</span>
          <button className="page-btn" disabled={page === totalPages} onClick={() => setPage((p) => p + 1)}>
            Next
          </button>
        </div>
      )}

      <ProcessWithdrawalModal
        show={!!target}
        withdrawal={target?.withdrawal}
        mode={target?.mode}
        onClose={() => setTarget(null)}
        onConfirm={handleConfirm}
        isSubmitting={isSubmitting}
      />

    </div>
  );
}

export default AdminWithdrawals;