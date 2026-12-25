import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const createProductSchema = z.object({
  name: z.string().trim().min(2).max(100),
  sku: z.string().trim().max(50).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  price: z.coerce.number().nonnegative(),
  isActive: z.boolean().optional().default(true),
});

const updateProductSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  sku: z.string().trim().max(50).optional().nullable(),
  description: z.string().trim().max(500).optional().nullable(),
  price: z.coerce.number().nonnegative().optional(),
  isActive: z.boolean().optional(),
});

// ========================================
// LIST PRODUCTS
// ========================================

export async function listProducts(req, res) {
  try {
    const products = await db.orm.public.Product
      .where({ workspaceId: req.user.workspaceId })
      .all()
      .toArray();

    return res.status(200).json({
      status: 'success',
      count: products.length,
      products,
    });
  } catch (error) {
    console.error('ListProducts error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء جلب المنتجات',
    });
  }
}

// ========================================
// GET ONE PRODUCT
// ========================================

export async function getProduct(req, res) {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف المنتج غير صالح',
      });
    }

    const product = await db.orm.public.Product
      .where({ id, workspaceId: req.user.workspaceId })
      .first();

    if (!product) {
      return res.status(404).json({
        status: 'error',
        message: 'المنتج غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      product,
    });
  } catch (error) {
    console.error('GetProduct error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء جلب المنتج',
    });
  }
}

// ========================================
// CREATE PRODUCT
// ========================================

export async function createProduct(req, res) {
  try {
    const validation = createProductSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات المنتج غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const { name, sku, description, price, isActive } = validation.data;

    const product = await db.orm.public.Product.create({
      workspaceId: req.user.workspaceId,
      name,
      sku: sku ?? null,
      description: description ?? null,
      price: price.toString(),
      isActive,
    });

    return res.status(201).json({
      status: 'success',
      message: 'تم إنشاء المنتج بنجاح',
      product,
    });
  } catch (error) {
    console.error('CreateProduct error:', error);

    if (error.code === 'P2002') {
      return res.status(409).json({
        status: 'error',
        message: 'رمز SKU مستخدم بالفعل في هذا المتجر',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء إنشاء المنتج',
    });
  }
}

// ========================================
// UPDATE PRODUCT
// ========================================

export async function updateProduct(req, res) {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف المنتج غير صالح',
      });
    }

    const validation = updateProductSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات التحديث غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const data = validation.data;
    const updateData = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.sku !== undefined) updateData.sku = data.sku;
    if (data.description !== undefined) updateData.description = data.description;
    if (data.price !== undefined) updateData.price = data.price.toString();
    if (data.isActive !== undefined) updateData.isActive = data.isActive;

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'لا توجد حقول للتحديث',
      });
    }

    const product = await db.orm.public.Product
      .where({ id, workspaceId: req.user.workspaceId })
      .updateFirst(updateData);

    if (!product) {
      return res.status(404).json({
        status: 'error',
        message: 'المنتج غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'تم تحديث المنتج بنجاح',
      product,
    });
  } catch (error) {
    console.error('UpdateProduct error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تحديث المنتج',
    });
  }
}

// ========================================
// DELETE PRODUCT
// ========================================

export async function deleteProduct(req, res) {
  try {
    const id = Number(req.params.id);

    if (!Number.isInteger(id)) {
      return res.status(400).json({
        status: 'error',
        message: 'معرّف المنتج غير صالح',
      });
    }

    const deleted = await db.orm.public.Product
      .where({ id, workspaceId: req.user.workspaceId })
      .deleteFirst();

    if (!deleted) {
      return res.status(404).json({
        status: 'error',
        message: 'المنتج غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'تم حذف المنتج بنجاح',
    });
  } catch (error) {
    console.error('DeleteProduct error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء حذف المنتج',
    });
  }
}