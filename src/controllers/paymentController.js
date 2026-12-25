
import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION
// ========================================

const createPaymentSchema = z.object({
  saleId: z.number().int().positive(),
  amount: z.coerce.number().positive(),
  method: z.string().trim().min(1).max(30).default('cash'),
  note: z.string().trim().max(500).nullable().optional(),
});

function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

// ========================================
// LIST PAYMENTS
// ========================================

export async function listPayments(req, res) {
  try {
    const workspaceId = req.user.workspaceId;

    const payments = await db.orm.public.Payment
      .where({ workspaceId })
      .all()
      .toArray();

    return res.status(200).json({
      status: 'success',
      count: payments.length,
      payments,
    });
  } catch (error) {
    console.error('ListPayments error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve payments',
    });
  }
}

// ========================================
// CREATE PAYMENT
// ========================================

export async function createPayment(req, res) {
  try {
    const validation = createPaymentSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid payment data',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const workspaceId = req.user.workspaceId;
    const userId = req.user.userId;

    const { saleId, amount, method, note } = validation.data;
    const amountCents = toCents(amount);

    if (!Number.isSafeInteger(amountCents) || amountCents <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid payment amount',
      });
    }

    const result = await db.transaction(async (tx) => {
      const sale = await tx.orm.public.Sale
        .where({ id: saleId, workspaceId })
        .first();

      if (!sale) {
        return { error: 'SALE_NOT_FOUND' };
      }

      const membership = await tx.orm.public.Membership
        .where({ userId, workspaceId })
        .first();

      if (!membership) {
        return { error: 'MEMBERSHIP_NOT_FOUND' };
      }

      const payments = await tx.orm.public.Payment
        .where({ saleId, workspaceId })
        .all()
        .toArray();

      const alreadyPaidCents = payments.reduce(
        (sum, payment) => sum + toCents(payment.amount),
        0
      );

      const totalCents = toCents(sale.totalAmount);
      const remainingCents = totalCents - alreadyPaidCents;

      if (amountCents > remainingCents) {
        return {
          error: 'OVERPAYMENT',
          remaining: fromCents(Math.max(0, remainingCents)),
        };
      }

      const payment = await tx.orm.public.Payment.create({
        workspaceId,
        saleId,
        recordedById: userId,
        amount: fromCents(amountCents),
        method,
        note: note ?? null,
      });

      const paidAfterCents = alreadyPaidCents + amountCents;
      const remainingAfterCents = Math.max(
        0,
        totalCents - paidAfterCents
      );

      return {
        payment,
        totalAmount: fromCents(totalCents),
        paidSoFar: fromCents(paidAfterCents),
        remainingBalance: fromCents(remainingAfterCents),
        isFullyPaid: remainingAfterCents === 0,
      };
    });

    if (result.error === 'SALE_NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Sale not found',
      });
    }

    if (result.error === 'MEMBERSHIP_NOT_FOUND') {
      return res.status(403).json({
        status: 'error',
        message: 'You do not have access to this workspace',
      });
    }

    if (result.error === 'OVERPAYMENT') {
      return res.status(400).json({
        status: 'error',
        message: 'Payment exceeds the remaining balance',
        remaining: result.remaining,
      });
    }

    return res.status(201).json({
      status: 'success',
      message: 'Payment created successfully',
      payment: result.payment,
      totalAmount: result.totalAmount,
      paidSoFar: result.paidSoFar,
      remainingBalance: result.remainingBalance,
      isFullyPaid: result.isFullyPaid,
    });
  } catch (error) {
    console.error('CreatePayment error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to create payment',
    });
  }
}

// ========================================
// DELETE PAYMENT
// ========================================

export async function deletePayment(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid payment ID',
      });
    }

    const result = await db.transaction(async (tx) => {
      const payment = await tx.orm.public.Payment
        .where({ id, workspaceId })
        .first();

      if (!payment) {
        return { error: 'PAYMENT_NOT_FOUND' };
      }

      const sale = await tx.orm.public.Sale
        .where({
          id: payment.saleId,
          workspaceId,
        })
        .first();

      if (!sale) {
        return { error: 'SALE_NOT_FOUND' };
      }

      const deletedPayment = await tx.orm.public.Payment
        .where({ id, workspaceId })
        .deleteFirst();

      if (!deletedPayment) {
        return { error: 'PAYMENT_NOT_FOUND' };
      }

      const remainingPayments = await tx.orm.public.Payment
        .where({
          saleId: payment.saleId,
          workspaceId,
        })
        .all()
        .toArray();

      const paidCents = remainingPayments.reduce(
        (sum, item) => sum + toCents(item.amount),
        0
      );

      const totalCents = toCents(sale.totalAmount);
      const remainingCents = Math.max(0, totalCents - paidCents);

      return {
        saleId: sale.id,
        deletedAmount: fromCents(toCents(payment.amount)),
        totalAmount: fromCents(totalCents),
        paidSoFar: fromCents(paidCents),
        remainingBalance: fromCents(remainingCents),
        paymentsCount: remainingPayments.length,
        isFullyPaid: remainingCents === 0,
      };
    });

    if (result.error === 'PAYMENT_NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Payment not found',
      });
    }

    if (result.error === 'SALE_NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Related sale not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Payment deleted successfully',
      ...result,
    });
  } catch (error) {
    console.error('DeletePayment error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete payment',
    });
  }
}
