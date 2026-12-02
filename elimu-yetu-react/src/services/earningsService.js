const API_URL = `${import.meta.env.VITE_API_URL}/api/payments`;

export const fetchMyEarnings = async (token) => {
  const response = await fetch(`${API_URL}/my-earnings`, {
    headers: { "Authorization": `Bearer ${token}` },
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to fetch earnings");
  return data; // { totalEarnings, totalSales, byMaterial, transactions }
};

export const requestWithdrawal = async (token, amount, method, payoutPhone = null) => {
  const response = await fetch(`${API_URL}/withdraw`, {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({ amount, method, payoutPhone }),
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Withdrawal request failed");
  return data;
};

export const fetchMyWithdrawals = async (token) => {
  const response = await fetch(`${API_URL}/my-withdrawals`, {
    headers: { "Authorization": `Bearer ${token}` },
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to fetch withdrawals");
  return data; // { withdrawals }
};

export const fetchAllWithdrawals = async (token, { status = "", page = 1 } = {}) => {
  const params = new URLSearchParams({ page, ...(status && { status }) });

  const response = await fetch(`${API_URL}/withdrawals?${params}`, {
    headers: { "Authorization": `Bearer ${token}` },
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to fetch withdrawals");
  return data; // { withdrawals, pendingCount, page, totalPages, total }
};

export const processWithdrawal = async (token, id, payload) => {
  const response = await fetch(`${API_URL}/withdrawals/${id}`, {
    method:  "PATCH",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify(payload),
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to process withdrawal");
  return data;
};