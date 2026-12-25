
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

    const result = await db.transaction(async (tx) => {
      // Verify sale belongs to this workspace
      const sale = await tx.orm.public.Sale
        .where({ id: saleId, workspaceId })
        .first();

      if (!sale) {
        return { error: 'SALE_NOT_FOUND' };
      }

      // Verify user membership
      const membership = await tx.orm.public.Membership
        .where({ userId, workspaceId })
        .first();

      if (!membership) {
        return { error: 'MEMBERSHIP_NOT_FOUND' };
      }

      // Calculate already paid amount
      const payments = await tx.orm.public.Payment
        .where({ saleId, workspaceId })
        .all()
        .toArray();

      const alreadyPaid = payments.reduce(
        (sum, payment) => sum + Number(payment.amount),
        0
      );

      const totalAmount = Number(sale.totalAmount);
      const remaining = totalAmount - alreadyPaid;

      if (amount > remaining + 0.000001) {
        return {
          error: 'OVERPAYMENT',
          remaining: Math.max(0, remaining),
        };
      }

      // Create payment
      const payment = await tx.orm.public.Payment.create({
        workspaceId,
        saleId,
        recordedById: userId,
        amount: amount.toFixed(2),
        method,
        note: note ?? null,
      });

      return {
        payment,
        remainingAfterPayment: Math.max(0, remaining - amount),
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
      remainingBalance: result.remainingAfterPayment,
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

    const payment = await db.orm.public.Payment
      .where({ id, workspaceId })
      .deleteFirst();

    if (!payment) {
      return res.status(404).json({
        status: 'error',
        message: 'Payment not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Payment deleted successfully',
    });
  } catch (error) {
    console.error('DeletePayment error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete payment',
    });
  }
}
