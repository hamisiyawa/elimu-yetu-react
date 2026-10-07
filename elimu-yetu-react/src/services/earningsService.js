const API_URL = `${import.meta.env.VITE_API_URL}/api/payments`;

export const fetchMyEarnings = async (token) => {
  const response = await fetch(`${API_URL}/my-earnings`, {
    headers: { "Authorization": `Bearer ${token}` },
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Failed to fetch earnings");
  return data; // { totalEarnings, totalSales, byMaterial, transactions }
};

export const requestWithdrawal = async (token, amount, method) => {
  const response = await fetch(`${API_URL}/withdraw`, {
    method:  "POST",
    headers: {
      "Content-Type":  "application/json",
      "Authorization": `Bearer ${token}`,
    },
    body: JSON.stringify({ amount, method }),
  });

  const data = await response.json();
  if (!response.ok) throw new Error(data.message || "Withdrawal request failed");
  return data;
};