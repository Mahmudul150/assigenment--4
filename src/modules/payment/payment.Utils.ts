import Stripe from "stripe";
import { PaymentStatus, RentalStatus } from "../../../generated/prisma/enums";
import { prisma } from "../../lib/prisma";
import stripe from "../../lib/stripe";

/**
 * Applies a verified, paid Checkout Session to the database.
 * Safe to call repeatedly: already-settled records are left untouched.
 */
export const fulfillCompletedCheckoutSession = async (
  session: Stripe.Checkout.Session
) => {
  if (session.payment_status !== "paid") {
    return null;
  }

  const rentalOrderId = session.metadata?.rentalOrderId;
  if (!rentalOrderId) {
    throw new Error("Rental Order ID Missing");
  }

  return prisma.$transaction(async (tx) => {
    const payment = await tx.payment.findUnique({
      where: { transactionId: session.id },
    });

    if (!payment) {
      throw new Error("No payment found for this Stripe session");
    }

    if (payment.rentalOrderId !== rentalOrderId) {
      throw new Error("Stripe session does not match the payment record");
    }

    if (payment.status !== PaymentStatus.COMPLETED) {
      await tx.payment.update({
        where: { id: payment.id },
        data: {
          status: PaymentStatus.COMPLETED,
          paidAt: new Date(),
        },
      });
    }

    await tx.rentalOrder.updateMany({
      where: {
        id: rentalOrderId,
        status: { not: RentalStatus.PAID },
      },
      data: {
        status: RentalStatus.PAID,
      },
    });

    return { paymentId: payment.id, rentalOrderId };
  });
};

export const handleCheckoutCompleted = async (
  session: Stripe.Checkout.Session
) => {
  await fulfillCompletedCheckoutSession(session);
};

/** Resolves the rental order behind a failed PaymentIntent. */
const resolveRentalOrderIdFromPaymentIntent = async (
  paymentIntent: Stripe.PaymentIntent
): Promise<string | null> => {
  if (paymentIntent.metadata?.rentalOrderId) {
    return paymentIntent.metadata.rentalOrderId;
  }

  // Older sessions did not attach metadata to the PaymentIntent, so fall back
  // to looking up the Checkout Session that owns this PaymentIntent.
  const sessions = await stripe.checkout.sessions.list({
    payment_intent: paymentIntent.id,
    limit: 1,
  });
  return sessions.data[0]?.metadata?.rentalOrderId ?? null;
};

export const handlePaymentFailed = async (
  paymentIntent: Stripe.PaymentIntent
) => {
  const rentalOrderId = await resolveRentalOrderIdFromPaymentIntent(paymentIntent);
  if (!rentalOrderId) {
    console.warn("No rental order found for failed payment intent");
    return;
  }

  // A failure must never invalidate a payment that was already completed.
  await prisma.payment.updateMany({
    where: {
      rentalOrderId,
      status: { not: PaymentStatus.COMPLETED },
    },
    data: {
      status: PaymentStatus.FAILED,
    },
  });
};

/** Handles expired / failed Checkout Sessions without ever marking a rental PAID. */
export const handleCheckoutExpired = async (
  session: Stripe.Checkout.Session
) => {
  const rentalOrderId = session.metadata?.rentalOrderId;
  if (!rentalOrderId) {
    return;
  }

  await prisma.payment.updateMany({
    where: {
      OR: [{ transactionId: session.id }, { rentalOrderId }],
      status: PaymentStatus.PENDING,
    },
    data: {
      status: PaymentStatus.FAILED,
    },
  });
};
