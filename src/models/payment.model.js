const mongoose = require("mongoose");

const PAYMENT_STATUSES = ["pending", "paid", "failed", "cancelled", "expired"];
const PAYMENT_PLANS = ["plus", "premium"];
const FULFILLMENT_STATUSES = ["not_started", "applied", "skipped", "failed"];

const paymentSchema = new mongoose.Schema(
  {
    invoiceNumber: { type: Number, unique: true },
    user: {
      type: mongoose.Schema.Types.ObjectId,
      ref: "User",
      required: true,
      index: true
    },
    provider: {
      type: String,
      enum: ["vnpay"],
      default: "vnpay",
      index: true
    },
    plan: {
      type: String,
      enum: PAYMENT_PLANS,
      required: true,
      index: true
    },
    billingPeriod: {
      type: String,
      enum: ["monthly", "annually"],
      required: true
    },
    amount: {
      type: Number,
      required: true,
      min: 0
    },
    currency: {
      type: String,
      enum: ["VND"],
      default: "VND"
    },
    txnRef: {
      type: String,
      required: true,
      unique: true,
      trim: true,
      index: true
    },
    orderInfo: {
      type: String,
      required: true,
      trim: true,
      maxlength: 255
    },
    status: {
      type: String,
      enum: PAYMENT_STATUSES,
      default: "pending",
      index: true
    },
    fulfillmentStatus: {
      type: String,
      enum: FULFILLMENT_STATUSES,
      default: "not_started",
      index: true
    },
    fulfilledAt: { type: Date, default: null },
    failureReason: { type: String, default: "", trim: true },
    paymentUrl: { type: String, default: "" },
    vnpTransactionNo: { type: String, default: "" },
    vnpBankCode: { type: String, default: "" },
    vnpResponseCode: { type: String, default: "" },
    vnpTransactionStatus: { type: String, default: "" },
    rawReturnPayload: { type: mongoose.Schema.Types.Mixed, default: null },
    paidAt: { type: Date, default: null }
  },
  { timestamps: true }
);

paymentSchema.index({ user: 1, createdAt: -1 });
paymentSchema.index({ user: 1, status: 1, createdAt: -1 });

paymentSchema.pre("save", async function (next) {
  if (this.isNew) {
    const lastPayment = await this.constructor
      .findOne({}, { invoiceNumber: 1 }, { sort: { invoiceNumber: -1 } })
      .lean();
    const lastInvoiceNumber = lastPayment?.invoiceNumber || 0;
    const counter = await this.constructor.db.collection("counters").findOneAndUpdate(
      { _id: "paymentInvoiceNumber" },
      [
        {
          $set: {
            seq: {
              $add: [
                { $max: [{ $ifNull: ["$seq", lastInvoiceNumber] }, lastInvoiceNumber] },
                1
              ]
            }
          }
        }
      ],
      { upsert: true, returnDocument: "after" }
    );

    this.invoiceNumber = counter.seq;
  }
  next();
});

module.exports = mongoose.model("Payment", paymentSchema);
