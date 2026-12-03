const express = require("express");
const router  = express.Router();
const { protect, authorise } = require("../middleware/authMiddleware");
const { initiatePayment, 
    getPaymentStatus, 
    mpesaCallback, 
    getMyEarnings, 
    requestWithdrawal,
    getMyWithdrawals,
    getAllWithdrawals,
    processWithdrawal   
} = require("../controllers/paymentController");

const {
  paymentInitiateLimiter, stkPhoneLimiter, withdrawLimiter,
} = require("../middleware/rateLimiter");

router.post("/initiate",               protect, paymentInitiateLimiter, stkPhoneLimiter, initiatePayment);
router.get ("/:purchaseId/status",     protect, getPaymentStatus);
router.get("/my-earnings",             protect, getMyEarnings);
router.post("/mpesa-callback",         mpesaCallback);

router.post("/withdraw",              protect, withdrawLimiter, requestWithdrawal);
router.get("/my-withdrawals",         protect, getMyWithdrawals);
router.get("/withdrawals",        protect, authorise("admin"), getAllWithdrawals);
router.patch("/withdrawals/:id",        protect, authorise("admin"), processWithdrawal);

module.exports = router;