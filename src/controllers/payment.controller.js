const responseHelper = require("../helpers/response.helper");
const paymentService = require("../services/payment/payment.service");
const vnpayService = require("../services/payment/vnpay.service");

const createVnpayPaymentUrl = async (req, res, next) => {
  try {
    const { payment, paymentUrl } = await paymentService.createVnpayPayment({
      user: req.user,
      body: req.body,
      req
    });

    return res.status(201).json(
      responseHelper.success("VNPay payment URL created", {
        paymentId: payment._id.toString(),
        txnRef: payment.txnRef,
        plan: payment.plan,
        amount: payment.amount,
        currency: payment.currency,
        status: payment.status,
        fulfillmentStatus: payment.fulfillmentStatus,
        paymentUrl
      })
    );
  } catch (error) {
    next(error);
  }
};

const handleVnpayReturn = async (req, res, next) => {
  try {
    const result = await paymentService.processVnpayReturn({ ...req.query });

    return res.redirect(
      vnpayService.getFrontendRedirectUrl({
        success: result.success,
        paymentId: result.payment?._id?.toString(),
        txnRef: result.txnRef,
        responseCode: result.responseCode
      })
    );
  } catch (error) {
    next(error);
  }
};

const handleVnpayIpn = async (req, res) => {
  try {
    const callbackResult = await paymentService.processVnpayCallback({ ...req.query });
    return res.status(200).json(paymentService.toVnpayIpnResponse(callbackResult));
  } catch (_error) {
    return res.status(200).json({
      RspCode: "99",
      Message: "Unknown error"
    });
  }
};

const getPaymentDetails = async (req, res, next) => {
  try {
    const payment = await paymentService.getPaymentForViewer({
      paymentId: req.params.paymentId,
      viewer: req.user
    });

    return res.status(200).json(
      responseHelper.success("Payment detail", payment)
    );
  } catch (error) {
    next(error);
  }
};

module.exports = {
  createVnpayPaymentUrl,
  handleVnpayReturn,
  handleVnpayIpn,
  getPaymentDetails
};
