const Material = require("../models/Material");
const Purchase = require("../models/Purchase");
const notify = require("../utils/notify");
const { splitAmount } = require("../config/paymentConfig");
const WithdrawalRequest = require("../models/WithdrawalRequest");
const {
  getAccessToken,
  generateTimestamp,
  generatePassword,
  formatPhoneForMpesa,
} = require("../config/daraja");
const User = require("../models/User");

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
    const { amount, method, payoutPhone } = req.body;

    if (!amount || amount < 50) {
      res.status(400);
      throw new Error("Minimum withdrawal amount is KES 50");
    }

    if (!["mpesa", "other"].includes(method)) {
      res.status(400);
      throw new Error("Please select a valid withdrawal method");
    }

    if (method === "mpesa" && !/^(07|01)\d{8}$/.test(payoutPhone || "")) {
      res.status(400);
      throw new Error("Enter a valid M-Pesa phone number");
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
      payoutPhone: method === "mpesa" ? payoutPhone : null,
    });

        
    // Remember this number so the modal pre-fills it next time
    if (method === "mpesa") {
      await User.findByIdAndUpdate(req.user._id, { payoutPhone });
    }

    // Let every admin know a payout is waiting
    const admins = await User.find({ role: "admin" }).select("_id");
    await Promise.all(admins.map((admin) =>
      notify({
        recipient: admin._id,
        type:      "info",
        message:   `${req.user.name} requested a withdrawal of KES ${Number(amount).toLocaleString()}`,
      })
    ));

    res.status(201).json({
      message: "Withdrawal request submitted — funds will be sent within 24 hours",
      request,
    });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   GET /api/payments/my-withdrawals
// @desc    The logged-in teacher's own withdrawal requests
// @access  Private
// ─────────────────────────────────────────────────────────────
const getMyWithdrawals = async (req, res, next) => {
  try {
    const withdrawals = await WithdrawalRequest.find({ teacher: req.user._id })
      .sort({ createdAt: -1 })
      .limit(50);

    res.status(200).json({ withdrawals });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   GET /api/payments/withdrawals
// @desc    All withdrawal requests, filterable by status
// @access  Private — admin only
// ─────────────────────────────────────────────────────────────
const getAllWithdrawals = async (req, res, next) => {
  try {
    const page  = parseInt(req.query.page)  || 1;
    const limit = parseInt(req.query.limit) || 15;
    const { status } = req.query;

    const filter = {};
    if (["pending", "completed", "rejected"].includes(status)) {
      filter.status = status;
    }

    const [total, pendingCount, withdrawals] = await Promise.all([
      WithdrawalRequest.countDocuments(filter),
      WithdrawalRequest.countDocuments({ status: "pending" }),
      WithdrawalRequest.find(filter)
        .populate("teacher", "name phone")
        // pending: oldest first so they're paid in order
        .sort(status === "pending" ? { createdAt: 1 } : { createdAt: -1 })
        .skip((page - 1) * limit)
        .limit(limit),
    ]);

    res.status(200).json({
      withdrawals,
      pendingCount,
      page,
      totalPages: Math.ceil(total / limit),
      total,
    });

  } catch (error) {
    next(error);
  }
};

// ─────────────────────────────────────────────────────────────
// @route   PATCH /api/payments/withdrawals/:id
// @desc    Mark a withdrawal as paid (with the M-Pesa reference)
//          or reject it (with a reason). Rejecting releases the
//          amount back into the teacher's available balance.
// @access  Private — admin only
// ─────────────────────────────────────────────────────────────
const processWithdrawal = async (req, res, next) => {
  try {
    const { status, payoutRef, reason } = req.body;

    if (!["completed", "rejected"].includes(status)) {
      res.status(400);
      throw new Error("Status must be 'completed' or 'rejected'");
    }

    if (status === "completed" && !payoutRef?.trim()) {
      res.status(400);
      throw new Error("Enter the M-Pesa reference for this payout");
    }

    if (status === "rejected" && !reason?.trim()) {
      res.status(400);
      throw new Error("Please give a reason for rejecting this request");
    }

    // Check-and-update in ONE atomic step, so two admins (or a
    // double-click) can never process the same request twice
    const withdrawal = await WithdrawalRequest.findOneAndUpdate(
      { _id: req.params.id, status: "pending" },
      {
        status,
        payoutRef:       status === "completed" ? payoutRef.trim() : null,
        rejectionReason: status === "rejected"  ? reason.trim()    : null,
        processedBy:     req.user._id,
        processedAt:     new Date(),
      },
      { new: true }
    );

    if (!withdrawal) {
      const exists = await WithdrawalRequest.exists({ _id: req.params.id });
      res.status(exists ? 409 : 404);
      throw new Error(
        exists ? "This request has already been processed" : "Withdrawal request not found"
      );
    }

    const amountText = `KES ${withdrawal.amount.toLocaleString()}`;

    await notify({
      recipient: withdrawal.teacher,
      type:      status === "completed" ? "success" : "danger",
      message:   status === "completed"
        ? `Your withdrawal of ${amountText} has been paid${
            withdrawal.method === "mpesa" ? ` to M-Pesa ${withdrawal.payoutPhone}` : ""
          } (ref ${withdrawal.payoutRef})`
        : `Your withdrawal of ${amountText} was rejected: ${withdrawal.rejectionReason}. The amount is back in your available balance.`,
    });

    res.status(200).json({
      message: status === "completed" ? "Marked as paid" : "Request rejected",
      withdrawal,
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
      payoutPhone: req.user.payoutPhone || req.user.phone || "",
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

module.exports = { 
  initiatePayment, 
  getPaymentStatus, 
  mpesaCallback, 
  getMyEarnings, 
  requestWithdrawal,
  getMyWithdrawals,
  getAllWithdrawals,
  processWithdrawal, 
};