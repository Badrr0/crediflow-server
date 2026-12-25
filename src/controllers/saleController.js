
import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const saleItemSchema = z.object({
  productId: z.number().int().positive().nullable().optional(),
  productName: z.string().trim().min(1).max(200),
  quantity: z.number().int().positive(),
  unitPrice: z.coerce.number().finite().nonnegative(),
});

const createSaleSchema = z.object({
  customerId: z.number().int().positive(),
  note: z.string().trim().max(500).nullable().optional(),
  items: z.array(saleItemSchema).min(1),
  paidAmount: z.coerce.number().finite().nonnegative().default(0),
});

// ========================================
// MONEY HELPERS
// ========================================

function toCents(amount) {
  return Math.round(Number(amount) * 100);
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

// ========================================
// LIST SALES
// ========================================

export async function listSales(req, res) {
  try {
    const workspaceId = req.user.workspaceId;

    const sales = await db.orm.public.Sale
      .where({ workspaceId })
      .all()
      .toArray();

    return res.status(200).json({
      status: 'success',
      count: sales.length,
      sales,
    });
  } catch (error) {
    console.error('ListSales error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch sales',
    });
  }
}

// ========================================
// GET ONE SALE (WITH ITEMS)
// ========================================

export async function getSale(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid sale ID',
      });
    }

    const sale = await db.orm.public.Sale
      .where({ id, workspaceId })
      .first();

    if (!sale) {
      return res.status(404).json({
        status: 'error',
        message: 'Sale not found',
      });
    }

    const items = await db.orm.public.SaleItem
      .where({ saleId: id, workspaceId })
      .all()
      .toArray();

    return res.status(200).json({
      status: 'success',
      sale: { ...sale, items },
    });
  } catch (error) {
    console.error('GetSale error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch sale',
    });
  }
}

// ========================================
// GET SALE SUMMARY
// ========================================

export async function getSaleSummary(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid sale ID',
      });
    }

    const sale = await db.orm.public.Sale
      .where({ id, workspaceId })
      .first();

    if (!sale) {
      return res.status(404).json({
        status: 'error',
        message: 'Sale not found',
      });
    }

    const payments = await db.orm.public.Payment
      .where({ saleId: id, workspaceId })
      .all()
      .toArray();

    const paidCents = payments.reduce(
      (sum, payment) => sum + toCents(payment.amount),
      0
    );

    const totalCents = toCents(sale.totalAmount);
    const remainingCents = Math.max(0, totalCents - paidCents);

    return res.status(200).json({
      status: 'success',
      saleId: id,
      totalAmount: fromCents(totalCents),
      paidSoFar: fromCents(paidCents),
      remaining: fromCents(remainingCents),
      paymentsCount: payments.length,
      isFullyPaid: remainingCents === 0,
    });
  } catch (error) {
    console.error('GetSaleSummary error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to fetch sale summary',
    });
  }
}

// ========================================
// CREATE SALE + INITIAL PAYMENT
// ========================================

export async function createSale(req, res) {
  try {
    const workspaceId = req.user.workspaceId;
    const userId = req.user.userId;

    const validation = createSaleSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid sale data',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const {
      customerId,
      note,
      items,
      paidAmount,
    } = validation.data;

    // Verify customer belongs to this workspace
    const customer = await db.orm.public.Customer
      .where({ id: customerId, workspaceId })
      .first();

    if (!customer) {
      return res.status(404).json({
        status: 'error',
        message: 'Customer not found',
      });
    }

    // Verify membership
    const membership = await db.orm.public.Membership
      .where({ userId, workspaceId })
      .first();

    if (!membership) {
      return res.status(403).json({
        status: 'error',
        message: 'You do not have access to this workspace',
      });
    }

    // Prepare sale items using cents
    const preparedItems = items.map((item) => {
      const unitPriceCents = toCents(item.unitPrice);
      const lineTotalCents = item.quantity * unitPriceCents;

      return {
        productId: item.productId ?? null,
        productName: item.productName,
        quantity: item.quantity,
        unitPriceCents,
        lineTotalCents,
      };
    });

    // Calculate total
    const totalCents = preparedItems.reduce(
      (sum, item) => sum + item.lineTotalCents,
      0
    );

    // Numeric(12,2) maximum
    const maxCents = 999999999999;

    if (!Number.isSafeInteger(totalCents) || totalCents > maxCents) {
      return res.status(400).json({
        status: 'error',
        message: 'Sale total is too large',
      });
    }

    const paidCents = toCents(paidAmount);

    if (!Number.isSafeInteger(paidCents) || paidCents > totalCents) {
      return res.status(400).json({
        status: 'error',
        message: 'Paid amount cannot be greater than the sale total',
      });
    }

    const remainingCents = totalCents - paidCents;

    // Create Sale + SaleItems + optional Payment atomically
    const result = await db.transaction(async (tx) => {
      const sale = await tx.orm.public.Sale.create({
        workspaceId,
        customerId,
        createdById: userId,
        totalAmount: fromCents(totalCents),
        note: note ?? null,
      });

      const createdItems = [];

      for (const item of preparedItems) {
        const saleItem = await tx.orm.public.SaleItem.create({
          workspaceId,
          saleId: sale.id,
          productId: item.productId,
          productName: item.productName,
          quantity: item.quantity,
          unitPrice: fromCents(item.unitPriceCents),
          lineTotal: fromCents(item.lineTotalCents),
        });

        createdItems.push(saleItem);
      }

      // Create initial payment only when the customer paid something
      let initialPayment = null;

      if (paidCents > 0) {
        initialPayment = await tx.orm.public.Payment.create({
          workspaceId,
          saleId: sale.id,
          recordedById: userId,
          amount: fromCents(paidCents),
          method: 'cash',
          note: null,
        });
      }

      return {
        sale,
        items: createdItems,
        initialPayment,
      };
    });

    return res.status(201).json({
      status: 'success',
      message: 'Sale created successfully',
      sale: {
        ...result.sale,
        items: result.items,
      },
      initialPayment: result.initialPayment,
      totalAmount: fromCents(totalCents),
      paidAmount: fromCents(paidCents),
      remainingBalance: fromCents(remainingCents),
      isFullyPaid: remainingCents === 0,
    });
  } catch (error) {
    console.error('CreateSale error:', error);

    if (error.code === 'P2003') {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid reference (customer or product)',
      });
    }

    if (
      error.code === 'P2010' ||
      String(error.message).includes('check')
    ) {
      return res.status(400).json({
        status: '400',
        message: 'Invalid value. Check quantities and prices.',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to create sale',
    });
  }
}

// ========================================
// DELETE SALE
// ========================================

export async function deleteSale(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid sale ID',
      });
    }

    const result = await db.transaction(async (tx) => {
      // Verify sale belongs to this workspace
      const sale = await tx.orm.public.Sale
        .where({ id, workspaceId })
        .first();

      if (!sale) {
        return { error: 'SALE_NOT_FOUND' };
      }

      // Delete payments first
      const payments = await tx.orm.public.Payment
        .where({ saleId: id, workspaceId })
        .all()
        .toArray();

      for (const payment of payments) {
        await tx.orm.public.Payment
          .where({
            id: payment.id,
            saleId: id,
            workspaceId,
          })
          .deleteFirst();
      }

      // Delete sale items
      const items = await tx.orm.public.SaleItem
        .where({ saleId: id, workspaceId })
        .all()
        .toArray();

      for (const item of items) {
        await tx.orm.public.SaleItem
          .where({
            id: item.id,
            saleId: id,
            workspaceId,
          })
          .deleteFirst();
      }

      // Delete sale last
      const deletedSale = await tx.orm.public.Sale
        .where({ id, workspaceId })
        .deleteFirst();

      if (!deletedSale) {
        return { error: 'SALE_NOT_FOUND' };
      }

      return {
        saleId: id,
        deletedPayments: payments.length,
        deletedItems: items.length,
      };
    });

    if (result.error === 'SALE_NOT_FOUND') {
      return res.status(404).json({
        status: 'error',
        message: 'Sale not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Sale and related records deleted successfully',
      ...result,
    });
  } catch (error) {
    console.error('DeleteSale error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete sale',
    });
  }
}
