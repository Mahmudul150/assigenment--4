import type Stripe from "stripe";
import { PaymentMethod, PaymentStatus } from "../../../generated/prisma/enums";
import config from "../../config";
import { prisma } from "../../lib/prisma";
import stripe from "../../lib/stripe";
import {
  fulfillCompletedCheckoutSession,
  handleCheckoutCompleted,
  handleCheckoutExpired,
  handlePaymentFailed,
} from "./payment.Utils";

const createPayment = async (customerId: string, rentalId: string) => {
  const transactionResult = await prisma.$transaction(async (tx) => {
    const rental = await tx.rentalOrder.findUniqueOrThrow({
      where: {
        id: rentalId,
      },
      include: {
        gear: true,
        payment: true,
      },
    });

    if (rental.customerId !== customerId) {
      throw new Error("Unauthorized");
    }

    if (rental.payment) {
      throw new Error("Payment already exists");
    }

    const session = await stripe.checkout.sessions.create({
      line_items: [
        {
          price_data: {
            currency: "BDT",
            product_data: {
              name: rental.gear.name,
            },
            unit_amount: rental.totalPrice * 100,
          },
          quantity: 1,
        },
      ],
      mode: "payment",
      payment_method_types: ["card"],
      success_url: `${config.frontend_url}/payment?success=true&session_id={CHECKOUT_SESSION_ID}`,
      cancel_url: `${config.frontend_url}/payment?success=false`,
      metadata: {
        rentalOrderId: rental.id,
      },
      payment_intent_data: {
        metadata: {
          rentalOrderId: rental.id,
        },
      },
    });

    if (!session.url) {
      throw new Error("Could not create Stripe Checkout Session");
    }


   const payment = await tx.payment.create({
     data: {
       transactionId: session.id,
       rentalOrderId: rental.id,
       amount: rental.totalPrice,
       provider: PaymentMethod.STRIPE,
       status: PaymentStatus.PENDING,
     },
   });

    return  session.url
  });
  return {
    paymentUrl: transactionResult,
  };
};

const confirmPayment = async (payload:Buffer , signature:string)=>{
   const endpointSecret = config.stripe_webhook_secret;

  const event = stripe.webhooks.constructEvent(
    payload,
    signature,
    endpointSecret
  );

switch (event.type) {

    case "checkout.session.completed":
    case "checkout.session.async_payment_succeeded":
      await handleCheckoutCompleted(event.data.object);
      break;

    case "checkout.session.expired":
    case "checkout.session.async_payment_failed":
      await handleCheckoutExpired(event.data.object);
      break;

    case "payment_intent.payment_failed":
      await handlePaymentFailed(event.data.object);
      break;

    default:
      console.log("Unhandled Stripe event:", event.type);
  }


}


/**
 * Verifies a Checkout Session directly with Stripe before trusting the browser.
 * Returns a discriminated result so the caller can show a clear message.
 */
const verifyPaymentSession = async (
  sessionId: string,
  customerId: string
): Promise<
  | { verified: true; payment: Awaited<ReturnType<typeof prisma.payment.findUniqueOrThrow>> }
  | { verified: false; reason: string }
> => {
  if (!/^cs_[A-Za-z0-9_]+$/.test(sessionId)) {
    return { verified: false, reason: "Invalid Checkout Session ID." };
  }

  let session: Stripe.Checkout.Session;
  try {
    session = await stripe.checkout.sessions.retrieve(sessionId);
  } catch {
    return { verified: false, reason: "Unable to retrieve the Checkout Session." };
  }

  if (session.payment_status !== "paid") {
    return { verified: false, reason: "Payment has not been completed yet." };
  }

  const rentalOrderId = session.metadata?.rentalOrderId;
  if (!rentalOrderId) {
    return { verified: false, reason: "Checkout Session is missing rental information." };
  }

  const payment = await prisma.payment.findUnique({
    where: { transactionId: session.id },
    include: { rentalOrder: true },
  });

  if (!payment || payment.rentalOrderId !== rentalOrderId) {
    return { verified: false, reason: "Checkout Session does not match a payment record." };
  }

  if (payment.rentalOrder.customerId !== customerId) {
    return { verified: false, reason: "This payment does not belong to you." };
  }

  if (
    session.amount_total != null &&
    session.amount_total !== Math.round(payment.amount * 100)
  ) {
    return { verified: false, reason: "Payment amount does not match the rental order." };
  }

  await fulfillCompletedCheckoutSession(session);

  return {
    verified: true,
    payment: await prisma.payment.findUniqueOrThrow({
      where: { id: payment.id },
      include: { rentalOrder: true },
    }),
  };
};

const getPaymentHistory = async (
  customerId: string
) => {

  return prisma.payment.findMany({

    where: {
      rentalOrder: {
        customerId,
      },
    },

    include: {
      rentalOrder: true,
    },

    orderBy: {
      createdAt: "desc",
    },
  });

};

const getPaymentByRentalId = async (
  rentalOrderId: string,
  customerId: string
) => {
  return prisma.payment.findFirstOrThrow({
    where: {
      rentalOrderId,
      rentalOrder: {
        customerId,
      },
    },
    include: {
      rentalOrder: true,
    },
  });
};

const getPaymentDetails = async (
  paymentId: string,
  customerId: string
) => {

  return prisma.payment.findFirstOrThrow({

    where: {
      id: paymentId,
      rentalOrder: {
        customerId,
      },
    },

    include: {
      rentalOrder: true,
    },
  });
};


export const paymentService = {
  createPayment,
  confirmPayment,
  verifyPaymentSession,
  getPaymentDetails,
  getPaymentHistory,
  getPaymentByRentalId
};
