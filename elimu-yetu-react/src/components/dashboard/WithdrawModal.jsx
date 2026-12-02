import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { requestWithdrawal } from "../../services/earningsService";
import { isLikelySafaricom } from "../../utils/carrier";

const MINIMUM_WITHDRAWAL = 50;
const PHONE_REGEX = /^(07|01)\d{8}$/;

const formatPhone = (p) => `${p.slice(0, 4)} ${p.slice(4, 7)} ${p.slice(7)}`;

function WithdrawModal({ show, availableBalance, defaultPayoutPhone, onClose, onSuccess }) {
  const { token } = useAuth();

  const [amount, setAmount]           = useState("");
  const [method, setMethod]           = useState("");
  const [payoutPhone, setPayoutPhone] = useState("");
  const [stage, setStage]             = useState("form"); // form | confirm
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [portalNode] = useState(() => document.createElement("div"));

  useEffect(() => {
    document.body.appendChild(portalNode);
    return () => {
      document.body.removeChild(portalNode);
    };
  }, [portalNode]);

  // Pre-fill with the saved payout number each time the modal opens
  useEffect(() => {
    if (show) setPayoutPhone(defaultPayoutPhone || "");
  }, [show, defaultPayoutPhone]);

  if (!show) return null;

  const handleClose = () => {
    setAmount("");
    setMethod("");
    setStage("form");
    onClose();
  };

  const validate = () => {
    const numAmount = Number(amount);

    if (!numAmount || numAmount < MINIMUM_WITHDRAWAL) {
      toast.error(`Minimum withdrawal amount is KES ${MINIMUM_WITHDRAWAL}`);
      return false;
    }
    if (numAmount > availableBalance) {
      toast.error(`You can only withdraw up to KES ${availableBalance.toLocaleString()}`);
      return false;
    }
    if (!method) {
      toast.error("Please select a withdrawal method");
      return false;
    }
    if (method === "mpesa" && !PHONE_REGEX.test(payoutPhone)) {
      toast.error("Enter a valid M-Pesa number, e.g. 0712345678");
      return false;
    }
    return true;
  };

  const handleContinue = () => {
    if (validate()) setStage("confirm");
  };

  const handleSubmit = async () => {
    setIsSubmitting(true);

    try {
      const data = await requestWithdrawal(
        token,
        Number(amount),
        method,
        method === "mpesa" ? payoutPhone : null
      );
      toast.success(data.message);
      handleClose();
      onSuccess();
    } catch (error) {
      toast.error(error.message);
      setStage("form");
    } finally {
      setIsSubmitting(false);
    }
  };

  const showCarrierWarning =
    method === "mpesa" && PHONE_REGEX.test(payoutPhone) && !isLikelySafaricom(payoutPhone);

  return createPortal(
    <div className="custom-modal-overlay">
      <div className="withdraw-modal">

        {/* GRADIENT HEADER */}
        <div className="withdraw-modal-header">
          <button className="withdraw-modal-close" onClick={handleClose}>
            <i className="bi bi-x-lg"></i>
          </button>
          <div className="withdraw-modal-icon">
            <i className="bi bi-wallet2"></i>
          </div>
          <div>
            <h5 className="mb-0">Withdraw Balance</h5>
            <p className="mb-0">Transfer your earnings to your preferred payment method.</p>
          </div>
        </div>

        <div className="withdraw-modal-body">

          {stage === "form" && (
            <>
              {/* BALANCE / LIMIT ROW */}
              <div className="withdraw-balance-row">
                <div className="withdraw-balance-item">
                  <div className="withdraw-balance-icon">
                    <i className="bi bi-wallet2"></i>
                  </div>
                  <div>
                    <p className="withdraw-balance-label">Available Balance</p>
                    <p className="withdraw-balance-value">KES {availableBalance.toLocaleString()}</p>
                  </div>
                </div>
                <div className="withdraw-balance-divider"></div>
                <div className="withdraw-balance-item">
                  <i className="bi bi-info-circle withdraw-info-icon"></i>
                  <div>
                    <p className="withdraw-balance-label">Minimum Limit</p>
                    <p className="withdraw-balance-value">KES {MINIMUM_WITHDRAWAL}</p>
                  </div>
                </div>
              </div>

              {/* AMOUNT */}
              <label className="withdraw-field-label">
                Amount to Withdraw <span className="text-danger">*</span>
              </label>
              <div className="withdraw-amount-input">
                <span>KES</span>
                <input
                  type="number"
                  placeholder="Enter amount (e.g. 100)"
                  value={amount}
                  onChange={(e) => setAmount(e.target.value)}
                />
              </div>

              {/* METHOD */}
              <label className="withdraw-field-label">
                Withdrawal Method <span className="text-danger">*</span>
              </label>
              <select
                className="form-select withdraw-method-select"
                value={method}
                onChange={(e) => setMethod(e.target.value)}
              >
                <option value="">Select a payment method</option>
                <option value="mpesa">M-Pesa</option>
                <option value="other">Other (coordinate with admin)</option>
              </select>

              {/* M-PESA NUMBER — only when M-Pesa is selected */}
              {method === "mpesa" && (
                <>
                  <label className="withdraw-field-label">
                    M-Pesa Number <span className="text-danger">*</span>
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    className="form-control"
                    placeholder="07XXXXXXXX"
                    value={payoutPhone}
                    onChange={(e) => setPayoutPhone(e.target.value.replace(/\D/g, ""))}
                  />
                  <small className="text-muted d-block mt-1">
                    Must be a Safaricom line registered for M-Pesa. This can be
                    different from your login number.
                  </small>

                  {showCarrierWarning && (
                    <div className="withdraw-warning">
                      <i className="bi bi-exclamation-triangle"></i>
                      This doesn't look like a Safaricom number, and M-Pesa only works on
                      Safaricom lines. If you've moved your number to Safaricom, you can
                      continue.
                    </div>
                  )}
                </>
              )}

              {/* INFO BANNER */}
              <div className="withdraw-info-banner">
                <i className="bi bi-info-circle"></i>
                Funds will be sent to the selected method within 24 hours.
              </div>

              <button className="withdraw-submit-btn" onClick={handleContinue}>
                <i className="bi bi-wallet2 me-2"></i>
                Continue
              </button>
            </>
          )}

          {stage === "confirm" && (
            <>
              <div className="withdraw-confirm-box">
                <p className="text-muted mb-1">You are requesting</p>
                <p className="withdraw-confirm-amount">KES {Number(amount).toLocaleString()}</p>

                {method === "mpesa" ? (
                  <>
                    <p className="text-muted mb-1">to be sent to M-Pesa number</p>
                    <p className="withdraw-confirm-phone">{formatPhone(payoutPhone)}</p>
                  </>
                ) : (
                  <p className="text-muted mb-0">
                    via another method. The admin will contact you to arrange it.
                  </p>
                )}
              </div>

              <p className="text-muted" style={{ fontSize: "0.85rem" }}>
                Payouts can't be redirected once sent, so please check the details are correct.
              </p>

              <div className="d-flex gap-2">
                <button
                  className="btn btn-outline-secondary flex-fill"
                  onClick={() => setStage("form")}
                  disabled={isSubmitting}
                >
                  Back
                </button>
                <button
                  className="withdraw-submit-btn flex-fill"
                  onClick={handleSubmit}
                  disabled={isSubmitting}
                >
                  {isSubmitting ? "Submitting..." : "Confirm"}
                </button>
              </div>
            </>
          )}

        </div>

      </div>
    </div>,
    portalNode
  );
}

export default WithdrawModal;