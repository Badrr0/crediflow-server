import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const saleItemSchema = z.object({
  productId: z.number().int().positive().nullable().optional(),
  productName: z.string().trim().min(1).max(200),
  quantity: z.number().int().positive(),
  unitPrice: z.coerce.number().nonnegative(),
});

const createSaleSchema = z.object({
  customerId: z.number().int().positive(),
  note: z.string().trim().max(500).nullable().optional(),
  items: z.array(saleItemSchema).min(1),
});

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
      message: 'حدث خطأ أثناء جلب المبيعات',
    });
  }
}

// ========================================
// GET ONE SALE (with items)
// ========================================

export async function getSale(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف البيع غير صالح',
      });
    }

    const sale = await db.orm.public.Sale
      .where({ id, workspaceId })
      .first();

    if (!sale) {
      return res.status(404).json({
        status: 'error',
        message: 'البيع غير موجود',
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
      message: 'حدث خطأ أثناء جلب البيع',
    });
  }
}

// ========================================
// GET SALE SUMMARY (total, paid, remaining)
// ========================================

export async function getSaleSummary(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف البيع غير صالح',
      });
    }

    const sale = await db.orm.public.Sale
      .where({ id, workspaceId })
      .first();

    if (!sale) {
      return res.status(404).json({
        status: 'error',
        message: 'البيع غير موجود',
      });
    }

    const payments = await db.orm.public.Payment
      .where({ saleId: id, workspaceId })
      .all()
      .toArray();

    const paidSoFar = payments.reduce(
      (sum, p) => sum + Number(p.amount),
      0
    );

    const totalAmount = Number(sale.totalAmount);
    const remaining = Math.max(0, totalAmount - paidSoFar);

    return res.status(200).json({
      status: 'success',
      saleId: id,
      totalAmount: totalAmount.toFixed(2),
      paidSoFar: paidSoFar.toFixed(2),
      remaining: remaining.toFixed(2),
      paymentsCount: payments.length,
      isFullyPaid: remaining <= 0.001,
    });
  } catch (error) {
    console.error('GetSaleSummary error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء جلب ملخص البيع',
    });
  }
}

// ========================================
// CREATE SALE (with items, in transaction)
// ========================================

export async function createSale(req, res) {
  try {
    const workspaceId = req.user.workspaceId;
    const userId = req.user.userId;

    const validation = createSaleSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات البيع غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { customerId, note, items } = validation.data;

    // Verify customer exists in this workspace
    const customer = await db.orm.public.Customer
      .where({ id: customerId, workspaceId })
      .first();

    if (!customer) {
      return res.status(404).json({
        status: 'error',
        message: 'العميل غير موجود',
      });
    }

    // Verify membership exists for createdById
    const membership = await db.orm.public.Membership
      .where({ userId, workspaceId })
      .first();

    if (!membership) {
      return res.status(403).json({
        status: 'error',
        message: 'ليس لديك صلاحية الوصول إلى هذا المتجر',
      });
    }

    // Prepare sale items
    const preparedItems = items.map((item) => {
      const lineTotal = item.quantity * item.unitPrice;

      return {
        productId: item.productId ?? null,
        productName: item.productName,
        quantity: item.quantity,
        unitPrice: item.unitPrice.toString(),
        lineTotal: lineTotal.toString(),
      };
    });

    // Calculate total amount
    const totalAmount = preparedItems
      .reduce((sum, item) => sum + Number(item.lineTotal), 0)
      .toString();

    // Create Sale + SaleItems atomically
    const result = await db.transaction(async (tx) => {
      const sale = await tx.orm.public.Sale.create({
        workspaceId,
        customerId,
        createdById: userId,
        totalAmount,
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
          unitPrice: item.unitPrice,
          lineTotal: item.lineTotal,
        });

        createdItems.push(saleItem);
      }

      return {
        sale,
        items: createdItems,
      };
    });

    return res.status(201).json({
      status: 'success',
      message: 'تم إنشاء البيع بنجاح',
      sale: {
        ...result.sale,
        items: result.items,
      },
    });
  } catch (error) {
    console.error('CreateSale error:', error);

    if (error.code === 'P2003') {
      return res.status(400).json({
        status: 'error',
        message: 'مرجع غير صالح (عميل أو منتج)',
      });
    }

    if (
      error.code === 'P2010' ||
      String(error.message).includes('check')
    ) {
      return res.status(400).json({
        status: 'error',
        message: 'قيمة غير صالحة (تحقق من الكميات والأسعار)',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء إنشاء البيع',
    });
  }
}

// ========================================
// DELETE SALE (cascade items)
// ========================================

export async function deleteSale(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف البيع غير صالح',
      });
    }

    // Verify sale belongs to this workspace
    const sale = await db.orm.public.Sale
      .where({ id, workspaceId })
      .first();

    if (!sale) {
      return res.status(404).json({
        status: 'error',
        message: 'البيع غير موجود',
      });
    }

    // Delete sale items and sale atomically
    const result = await db.transaction(async (tx) => {
      const items = await tx.orm.public.SaleItem
        .where({ saleId: id, workspaceId })
        .all()
        .toArray();

      // Delete items first
      for (const item of items) {
        await tx.orm.public.SaleItem
          .where({
            id: item.id,
            saleId: id,
            workspaceId,
          })
          .deleteFirst();
      }

      // Delete sale after its items
      const deletedSale = await tx.orm.public.Sale
        .where({ id, workspaceId })
        .deleteFirst();

      return deletedSale;
    });

    if (!result) {
      return res.status(404).json({
        status: 'error',
        message: 'البيع غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'تم حذف البيع بنجاح',
    });
  } catch (error) {
    console.error('DeleteSale error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء حذف البيع',
    });
  }
}