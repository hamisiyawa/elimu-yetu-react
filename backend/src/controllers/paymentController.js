const Material = require("../models/Material");
const Purchase = require("../models/Purchase");
const { splitAmount } = require("../config/paymentConfig");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const {
  getAccessToken,
  generateTimestamp,
  generatePassword,
  formatPhoneForMpesa,
} = require("../config/daraja");

// ─────────────────────────────────────────────────────────────
// @route   POST /api/payments/initiate
// @desc    Start a real M-Pesa STK Push payment for a material.
// @access  Private
// ─────────────────────────────────────────────────────────────
const initiatePayment = async (req, res, next) => {
  try {
    const { materialId, phone } = req.body;

    if (!materialId || !phone) {
      res.status(400);
      throw new Error("materialId and phone are required");
    }

    if (!/^(07|01)\d{8}$/.test(phone)) {
      res.status(400);
      throw new Error("Enter a valid phone number");
    }

    const material = await Material.findById(materialId);
    if (!material || material.status !== "approved") {
      res.status(404);
      throw new Error("Material not found");
    }

    if (material.isFree) {
      res.status(400);
      throw new Error("This material is free — no payment needed");
    }

    const existing = await Purchase.findOne({
      buyer: req.user._id, material: material._id, status: "completed",
    });
    if (existing) {
      res.status(409);
      throw new Error("You already own this material");
    }

    const { teacherEarning, platformFee } = splitAmount(material.price);

    const purchase = await Purchase.create({
      buyer:      req.user._id,
      material:   material._id,
      amountPaid: material.price,
      teacherEarning,
      platformFee,
      paymentMethod: "mpesa",
      status: "pending",
    });

    // ── Real Daraja STK Push ────────────────────────────────────
    const accessToken = await getAccessToken();
    const timestamp    = generateTimestamp();
    const password     = generatePassword(timestamp);

    const stkResponse = await fetch(
      `${process.env.MPESA_BASE_URL}/mpesa/stkpush/v1/processrequest`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "Authorization": `Bearer ${accessToken}`,
        },
        body: JSON.stringify({
          BusinessShortCode: process.env.MPESA_SHORTCODE,
          Password: password,
          Timestamp: timestamp,
          TransactionType: "CustomerPayBillOnline",
          Amount: Math.round(material.price),
          PartyA: formatPhoneForMpesa(phone),
          PartyB: process.env.MPESA_SHORTCODE,
          PhoneNumber: formatPhoneForMpesa(phone),
          CallBackURL: process.env.MPESA_CALLBACK_URL,
          AccountReference: material.title.slice(0, 20),
          TransactionDesc: "Elimu Yetu material purchase",
        }),
      }
    );

    const stkData = await stkResponse.json();

    if (!stkResponse.ok || stkData.ResponseCode !== "0") {
      await Purchase.findByIdAndUpdate(purchase._id, { status: "failed" });
      res.status(502);
      throw new Error(stkData.errorMessage || "Failed to initiate M-Pesa payment");
    }

    await Purchase.findByIdAndUpdate(purchase._id, {
      checkoutRequestId: stkData.CheckoutRequestID,
      merchantRequestId: stkData.MerchantRequestID,
    });

    res.status(201).json({
      message: "Payment request sent — check your phone",
      purchaseId: purchase._id,
    });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   POST /api/payments/mpesa-callback
// @desc    Safaricom calls this once the customer enters their
//          PIN (or cancels/times out). Must always respond 200,
//          or Safaricom retries 3x then quarantines this app.
// @access  Public — Safaricom's own servers call this, not a
//          logged-in user, so it can't require a JWT
// ─────────────────────────────────────────────────────────────
const mpesaCallback = async (req, res) => {
  try {
    const callback = req.body?.Body?.stkCallback;

    if (!callback) {
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    const purchase = await Purchase.findOne({
      checkoutRequestId: callback.CheckoutRequestID,
    });

    if (!purchase) {
      return res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
    }

    if (callback.ResultCode === 0) {
      const items = callback.CallbackMetadata?.Item || [];
      const receipt = items.find((i) => i.Name === "MpesaReceiptNumber")?.Value;

      purchase.status = "completed";
      purchase.transactionRef = receipt || null;
      await purchase.save();
    } else {
      purchase.status = "failed";
      await purchase.save();
    }

    res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });

  } catch (error) {
    console.error("M-Pesa callback error:", error.message);
    res.status(200).json({ ResultCode: 0, ResultDesc: "Accepted" });
  }
};

// ─────────────────────────────────────────────────────────────
// @route   GET /api/payments/:purchaseId/status
// @desc    Poll the status of a pending payment
// @access  Private
// ─────────────────────────────────────────────────────────────
const getPaymentStatus = async (req, res, next) => {
  try {
    const purchase = await Purchase.findOne({
      _id: req.params.purchaseId,
      buyer: req.user._id, // can only check your own purchase
    });

    if (!purchase) {
      res.status(404);
      throw new Error("Purchase not found");
    }

    res.status(200).json({ status: purchase.status });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   POST /api/payments/withdraw
// @desc    Submit a withdrawal request — admin processes it
//          manually for now (no automated M-Pesa B2C payout yet).
// @access  Private — teacher only
// ─────────────────────────────────────────────────────────────
const requestWithdrawal = async (req, res, next) => {
  try {
    const { amount, method } = req.body;

    if (!amount || amount < 50) {
      res.status(400);
      throw new Error("Minimum withdrawal amount is KES 50");
    }

    if (!["mpesa", "other"].includes(method)) {
      res.status(400);
      throw new Error("Please select a valid withdrawal method");
    }

    // Recompute available balance server-side — never trust a
    // client-sent balance figure for something involving real money
    const completedPurchases = await Purchase.find({ status: "completed" })
      .populate({ path: "material", match: { uploadedBy: req.user._id }, select: "_id" });
    const myPurchases = completedPurchases.filter((p) => p.material);
    const totalEarnings = myPurchases.reduce((sum, p) => sum + p.teacherEarning, 0);

    const priorWithdrawals = await WithdrawalRequest.find({
      teacher: req.user._id,
      status: { $in: ["pending", "completed"] },
    });
    const totalWithdrawn = priorWithdrawals.reduce((sum, w) => sum + w.amount, 0);
    const availableBalance = Math.max(0, totalEarnings - totalWithdrawn);

    if (amount > availableBalance) {
      res.status(400);
      throw new Error(`You can only withdraw up to KES ${availableBalance.toLocaleString()}`);
    }

    const request = await WithdrawalRequest.create({
      teacher: req.user._id,
      amount,
      method,
      payoutPhone: method === "mpesa" ? req.user.phone : null,
    });

    res.status(201).json({
      message: "Withdrawal request submitted — funds will be sent within 24 hours",
      request,
    });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   GET /api/payments/my-earnings
// @desc    Aggregate the logged-in teacher's earnings — total,
//          per-material breakdown, a transaction list, and a
//          real 7-day trend (used for the dashboard sparklines).
// @access  Private — teacher only
// ─────────────────────────────────────────────────────────────
const getMyEarnings = async (req, res, next) => {
  try {
    const completedPurchases = await Purchase.find({ status: "completed" })
      .populate({
        path: "material",
        match: { uploadedBy: req.user._id },
        select: "title",
      })
      .populate("buyer", "name")
      .sort({ createdAt: -1 });

    const myPurchases = completedPurchases.filter((p) => p.material);

    const totalEarnings = myPurchases.reduce((sum, p) => sum + p.teacherEarning, 0);
        // Available balance = lifetime earnings minus anything already
    // requested (pending or completed) — prevents withdrawing the
    // same money twice while a request is still being processed
    const priorWithdrawals = await WithdrawalRequest.find({
      teacher: req.user._id,
      status: { $in: ["pending", "completed"] },
    });
    const totalWithdrawn = priorWithdrawals.reduce((sum, w) => sum + w.amount, 0);
    const availableBalance = Math.max(0, totalEarnings - totalWithdrawn);
    const totalSales     = myPurchases.length;

    // ── Per-material breakdown ──────────────────────────────────
    const byMaterial = {};
    for (const p of myPurchases) {
      const id = p.material._id.toString();
      if (!byMaterial[id]) {
        byMaterial[id] = { materialId: id, title: p.material.title, sales: 0, earnings: 0 };
      }
      byMaterial[id].sales    += 1;
      byMaterial[id].earnings += p.teacherEarning;
    }

    // ── 14-day buckets — last 7 days + the 7 before that, so we
    // can show a real sparkline AND a genuine week-over-week % ──
    const now = new Date();
    const earningsBuckets = Array(14).fill(0);
    const salesBuckets    = Array(14).fill(0);

    for (const p of myPurchases) {
      const daysAgo = Math.floor((now - new Date(p.createdAt)) / (1000 * 60 * 60 * 24));
      if (daysAgo >= 0 && daysAgo < 14) {
        earningsBuckets[13 - daysAgo] += p.teacherEarning;
        salesBuckets[13 - daysAgo]    += 1;
      }
    }

    const last7DaysEarnings = earningsBuckets.slice(7, 14);
    const prev7DaysEarnings = earningsBuckets.slice(0, 7);
    const last7DaysSales    = salesBuckets.slice(7, 14);

    const sumEarnings7 = last7DaysEarnings.reduce((a, b) => a + b, 0);
    const prevEarnings7 = prev7DaysEarnings.reduce((a, b) => a + b, 0);

    const earningsChangePercent = prevEarnings7 === 0
      ? (sumEarnings7 > 0 ? 100 : 0)
      : Math.round(((sumEarnings7 - prevEarnings7) / prevEarnings7) * 100);

    res.status(200).json({
      totalEarnings,
      availableBalance,
      totalSales,
      byMaterial: Object.values(byMaterial).sort((a, b) => b.earnings - a.earnings),
      transactions: myPurchases.map((p) => ({
        _id: p._id,
        materialTitle: p.material.title,
        buyerName: p.buyer?.name || "Unknown",
        amountPaid: p.amountPaid,
        teacherEarning: p.teacherEarning,
        transactionRef: p.transactionRef,
        createdAt: p.createdAt,
      })),
      last7DaysEarnings,
      last7DaysSales,
      earningsChangePercent,
    });

  } catch (error) {
    next(error);
  }
};

module.exports = { initiatePayment, getPaymentStatus, mpesaCallback, getMyEarnings, requestWithdrawal };