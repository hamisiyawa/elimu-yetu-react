const mongoose = require("mongoose");

const withdrawalRequestSchema = new mongoose.Schema(
  {
    teacher: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true,
    },

    amount: {
      type: Number,
      required: true,
      min: 50, // matches the platform's minimum withdrawal limit
    },

    method: {
      type: String,
      enum: ["mpesa", "other"],
      required: true,
    },

    // For M-Pesa, this is the teacher's registered phone at the
    // time of the request — kept as a snapshot, not a live lookup,
    // in case they change their number later
    payoutPhone: {
      type: String,
      default: null,
    },

    status: {
      type: String,
      enum: ["pending", "completed", "rejected"],
      default: "pending",
    },

        payoutRef: {
      type: String,
      default: null,
      trim: true,
    },
    rejectionReason: {
      type: String,
      default: null,
    },
    processedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      default: null,
    },
    processedAt: {
      type: Date,
      default: null,
    }
  },
  { timestamps: true }
);

module.exports = mongoose.model("WithdrawalRequest", withdrawalRequestSchema);