import { NextFunction, Request, Response } from "express";
import { catchAsync } from "../../utils/catchAsync";
import { sendResponse } from "../../utils/sendResponse";
import httpStatus from 'http-status';
import { paymentService } from "./payment.service";

const createPayment = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
    const customerId = req.user?.id
    const rentalId = req.body.rentalId
    const result = await paymentService.createPayment(customerId as string , rentalId)

    sendResponse(res,{
        success:true,
        statusCode:httpStatus.OK,
        message:"Payment session created successfully",
        data:result
    })
})
  
const confirmPayment = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
  
    const payload = req.body as Buffer;
    const signature = req.headers["stripe-signature"];

    if (!signature || typeof signature !== "string") {
      sendResponse(res, {
        success: false,
        statusCode: httpStatus.BAD_REQUEST,
        message: "Missing Stripe signature.",
        data: null,
      });
      return;
    }

   await paymentService.confirmPayment(payload, signature);

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Payment confirmed successfully",
    data: {

    }
  });
});

const verifyPayment = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
  const customerId = req.user?.id;
  const sessionId = String(req.body?.sessionId ?? "");

  if (!sessionId) {
    sendResponse(res, {
      success: false,
      statusCode: httpStatus.BAD_REQUEST,
      message: "Missing sessionId.",
      data: null,
    });
    return;
  }

  const result = await paymentService.verifyPaymentSession(
    sessionId,
    customerId as string
  );

  sendResponse(res, {
    success: result.verified,
    statusCode: httpStatus.OK,
    message: result.verified ? "Payment verified successfully" : result.reason,
    data: result,
  });
});

const getPaymentHistory = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
  const customerId = req.user?.id;

  const result = await paymentService.getPaymentHistory(
    customerId as string
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Payment history retrieved successfully",
    data: result,
  });
});


const getPaymentByRentalId = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
  const customerId = req.user?.id;
  const rentalOrderId = req.params.rentalId;
  const result = await paymentService.getPaymentByRentalId(
    rentalOrderId as string,
    customerId as string
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Payment retrieved successfully",
    data: result,
  });
});

const getPaymentDetails = catchAsync(async (req:Request, res:Response,next:NextFunction) => {
  const customerId = req.user?.id;
    const paymentId =  req.params.id
  const result = await paymentService.getPaymentDetails(
   paymentId as string,
    customerId as string
    
  );

  sendResponse(res, {
    success: true,
    statusCode: httpStatus.OK,
    message: "Payment details retrieved successfully",
    data: result,
  });
});

export const paymentController = {
    createPayment,
    confirmPayment,
    verifyPayment,
    getPaymentHistory,
    getPaymentByRentalId,
    getPaymentDetails,
}
