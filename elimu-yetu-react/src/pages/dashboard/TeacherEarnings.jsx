import { useState, useEffect, useMemo } from "react";
import { toast } from "react-toastify";
import { useAuth } from "../../context/AuthContext";
import { fetchMyEarnings } from "../../services/earningsService";
import Sparkline from "../../components/dashboard/Sparkline";
import WithdrawModal from "../../components/dashboard/WithdrawModal";

function TeacherEarnings() {
  const { token } = useAuth();

  const [earnings, setEarnings] = useState({
    totalEarnings: 0, totalSales: 0, byMaterial: [], transactions: [],
    last7DaysEarnings: [], last7DaysSales: [], earningsChangePercent: 0,
  });
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeTab, setActiveTab] = useState("earning"); // earning | withdraw
  const [search, setSearch] = useState("");
  const [showWithdrawModal, setShowWithdrawModal] = useState(false);

  useEffect(() => {
    if (!token) return;

    const load = async () => {
      try {
        const data = await fetchMyEarnings(token);
        setEarnings(data);
      } catch (err) {
        setError(err.message);
      } finally {
        setIsLoading(false);
      }
    };

    load();
  }, [token]);

  const filteredMaterials = useMemo(() => {
    if (!search.trim()) return earnings.byMaterial;
    const q = search.trim().toLowerCase();
    return earnings.byMaterial.filter((m) => m.title.toLowerCase().includes(q));
  }, [earnings.byMaterial, search]);

  const handleExport = () => {
    if (earnings.byMaterial.length === 0) {
      toast.info("Nothing to export yet.");
      return;
    }

    const rows = [
      ["Material", "Sales", "Total Earnings (KES)"],
      ...earnings.byMaterial.map((m) => [m.title, m.sales, m.earnings]),
    ];
    const csv = rows.map((r) => r.map((v) => `"${v}"`).join(",")).join("\n");
    const blob = new Blob([csv], { type: "text/csv" });
    const url = window.URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "earnings-export.csv";
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.URL.revokeObjectURL(url);
  };

  const handleWithdraw = () => {
    setShowWithdrawModal(true);
  };

  if (isLoading) {
    return (
      <div className="text-center py-5">
        <div className="spinner-border text-warning" role="status"></div>
      </div>
    );
  }

  if (error) {
    return <div className="alert alert-danger">{error}</div>;
  }

  const trendUp = earnings.earningsChangePercent >= 0;

  return (
    <div className="dashboard-home">

      {/* HEADER */}
      <div className="earnings-page-header mb-4">
        <div>
          <h1 className="dashboard-title mb-1">Earnings</h1>
          <p className="dashboard-subtitle mb-0">
            Get an overview of your earnings — see what's selling and track your payouts.
          </p>
        </div>

        <div className="earnings-header-actions">
          <button className="btn btn-outline-secondary" onClick={handleExport}>
            <i className="bi bi-download me-2"></i>
            Export List
          </button>
          <button className="btn btn-warning fw-semibold" onClick={handleWithdraw}>
            <i className="bi bi-plus-lg me-2"></i>
            Withdraw Balance
          </button>
        </div>
      </div>

      {/* STAT CARDS */}
      <div className="row">
        <div className="col-md-4 mb-4">
          <div className="earnings-stat-card">
            <div className="earnings-stat-icon" style={{ background: "#FFA500" }}>
              <i className="bi bi-cash-coin"></i>
            </div>
            <div className="earnings-stat-body">
              <p className="earnings-stat-label">All Time Earnings</p>
              <p className="earnings-stat-value">KES {earnings.totalEarnings.toLocaleString()}</p>
            </div>
            <div className="earnings-stat-chart">
              <Sparkline data={earnings.last7DaysEarnings} color="#FFA500" />
            </div>
            <div className={`earnings-stat-trend ${trendUp ? "up" : "down"}`}>
              <i className={`bi ${trendUp ? "bi-arrow-up" : "bi-arrow-down"}`}></i>
              {Math.abs(earnings.earningsChangePercent)}% vs last week
            </div>
          </div>
        </div>

        <div className="col-md-4 mb-4">
          <div className="earnings-stat-card">
            <div className="earnings-stat-icon" style={{ background: "#198754" }}>
              <i className="bi bi-bag-check"></i>
            </div>
            <div className="earnings-stat-body">
              <p className="earnings-stat-label">Total Sales</p>
              <p className="earnings-stat-value">{earnings.totalSales}</p>
            </div>
            <div className="earnings-stat-chart">
              <Sparkline data={earnings.last7DaysSales} color="#198754" />
            </div>
            <div className="earnings-stat-trend up">
              <i className="bi bi-bag"></i>
              {earnings.last7DaysSales.reduce((a, b) => a + b, 0)} this week
            </div>
          </div>
        </div>

        <div className="col-md-4 mb-4">
          <div className="earnings-stat-card">
            <div className="earnings-stat-icon" style={{ background: "#0D6EFD" }}>
              <i className="bi bi-folder2-open"></i>
            </div>
            <div className="earnings-stat-body">
              <p className="earnings-stat-label">Materials Sold</p>
              <p className="earnings-stat-value">{earnings.byMaterial.length}</p>
            </div>
            <div className="earnings-stat-trend neutral">
              Distinct materials with at least one sale
            </div>
          </div>
        </div>
      </div>

      {/* TABS */}
      <div className="earnings-tabs">
        <button
          className={`earnings-tab ${activeTab === "earning" ? "active" : ""}`}
          onClick={() => setActiveTab("earning")}
        >
          <i className="bi bi-graph-up me-2"></i>
          Earning History
        </button>
        <button
          className={`earnings-tab ${activeTab === "withdraw" ? "active" : ""}`}
          onClick={() => setActiveTab("withdraw")}
        >
          <i className="bi bi-arrow-down-circle me-2"></i>
          Withdraw History
        </button>
      </div>

      {activeTab === "earning" ? (
        <>
          {/* SEARCH */}
          <div className="earnings-toolbar">
            <div className="earnings-search">
              <i className="bi bi-search"></i>
              <input
                type="text"
                placeholder="Search by material name"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
          </div>

          {/* TABLE */}
          {filteredMaterials.length === 0 ? (
            <p className="text-muted py-4">
              {earnings.byMaterial.length === 0
                ? "No sales yet — once someone buys a paid material, it'll show up here."
                : "No materials match your search."}
            </p>
          ) : (
            <>
              <div className="table-responsive dashboard-table d-none d-md-block">
                <table className="table align-middle">
                  <thead>
                    <tr>
                      <th>Material</th>
                      <th>Total Sales</th>
                      <th className="text-end">Total Earning</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredMaterials.map((m) => (
                      <tr key={m.materialId}>
                        <td className="fw-semibold">{m.title}</td>
                        <td>{m.sales}</td>
                        <td className="text-end fw-semibold">KES {m.earnings.toLocaleString()}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="d-md-none mobile-users-list">
                {filteredMaterials.map((m) => (
                  <div key={m.materialId} className="mobile-user-card">
                    <div className="mobile-user-card-top">
                      <p className="mobile-card-subject mb-0">{m.title}</p>
                    </div>
                    <div className="mobile-user-card-bottom">
                      <span className="text-muted">{m.sales} sale{m.sales !== 1 ? "s" : ""}</span>
                      <span className="fw-semibold">KES {m.earnings.toLocaleString()}</span>
                    </div>
                  </div>
                ))}
              </div>
            </>
          )}
        </>
      ) : (
        <div className="earnings-empty-state">
          <i className="bi bi-arrow-down-circle"></i>
          <p className="fw-semibold mb-1">No withdrawal history yet</p>
          <p className="text-muted">Withdrawals aren't live yet — this will fill in once payouts launch.</p>
        </div>
      )}

      <WithdrawModal
        show={showWithdrawModal}
        availableBalance={earnings.availableBalance}
        onClose={() => setShowWithdrawModal(false)}
        onSuccess={() => {
          // Refresh so the balance reflects the new pending request
          fetchMyEarnings(token).then(setEarnings).catch(() => {});
        }}
      />

    </div>
  );
}

export default TeacherEarnings;