const express = require("express");
const router  = express.Router();
const { protect } = require("../middleware/authMiddleware");
const { initiatePayment, 
    getPaymentStatus, mpesaCallback, getMyEarnings, requestWithdrawal} = require("../controllers/paymentController");

router.post("/initiate",               protect, initiatePayment);
router.get ("/:purchaseId/status",     protect, getPaymentStatus);
router.get("/my-earnings",             protect, getMyEarnings);
router.post("/mpesa-callback",         mpesaCallback);
router.post("/withdraw",              protect, requestWithdrawal);


module.exports = router;