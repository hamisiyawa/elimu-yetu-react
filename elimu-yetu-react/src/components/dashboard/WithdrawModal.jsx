import { useState, useEffect } from "react";
import { createPortal } from "react-dom";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { requestWithdrawal } from "../../services/earningsService";

const MINIMUM_WITHDRAWAL = 50;

function WithdrawModal({ show, availableBalance, onClose, onSuccess }) {
  const { user } = useAuth();
  const { token } = useAuth();

  const [amount, setAmount] = useState("");
  const [method, setMethod] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);

  const [portalNode] = useState(() => document.createElement("div"));

  useEffect(() => {
    document.body.appendChild(portalNode);
    return () => {
      document.body.removeChild(portalNode);
    };
  }, [portalNode]);

  if (!show) return null;

  const handleClose = () => {
    setAmount("");
    setMethod("");
    onClose();
  };

  const handleSubmit = async () => {
    const numAmount = Number(amount);

    if (!numAmount || numAmount < MINIMUM_WITHDRAWAL) {
      toast.error(`Minimum withdrawal amount is KES ${MINIMUM_WITHDRAWAL}`);
      return;
    }

    if (numAmount > availableBalance) {
      toast.error(`You can only withdraw up to KES ${availableBalance.toLocaleString()}`);
      return;
    }

    if (!method) {
      toast.error("Please select a withdrawal method");
      return;
    }

    setIsSubmitting(true);

    try {
      const data = await requestWithdrawal(token, numAmount, method);
      toast.success(data.message);
      handleClose();
      onSuccess();
    } catch (error) {
      toast.error(error.message);
    } finally {
      setIsSubmitting(false);
    }
  };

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
          <h5 className="mb-1">Withdraw Balance</h5>
          <p className="mb-0">Transfer your earnings to your preferred payment method.</p>
        </div>

        <div className="withdraw-modal-body">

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
            <option value="mpesa">M-Pesa — {user?.phone}</option>
            <option value="other">Other (coordinate with admin)</option>
          </select>

          {/* INFO BANNER */}
          <div className="withdraw-info-banner">
            <i className="bi bi-info-circle"></i>
            Funds will be sent to the selected method within 24 hours.
          </div>

          {/* SUBMIT */}
          <button
            className="withdraw-submit-btn"
            onClick={handleSubmit}
            disabled={isSubmitting}
          >
            <i className="bi bi-wallet2 me-2"></i>
            {isSubmitting ? "Submitting..." : "Withdraw"}
          </button>

        </div>

      </div>
    </div>,
    portalNode
  );
}

export default WithdrawModal;