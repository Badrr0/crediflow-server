
import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const customerSchema = z.object({
  name: z.string().trim().min(2).max(100),

  phone: z.string().trim().max(30).nullable().optional(),

  // Empty email is converted to null.
  // If provided, it must be a valid email address.
  email: z.preprocess(
    (value) =>
      typeof value === 'string' && value.trim() === ''
        ? null
        : value,
    z.string().trim().email().max(255).nullable().optional()
  ),

  notes: z.string().trim().max(2000).nullable().optional(),
});

const updateCustomerSchema = customerSchema
  .partial()
  .refine(
    (data) => Object.keys(data).length > 0,
    { message: 'At least one field must be provided' }
  );

// ========================================
// GET ALL CUSTOMERS
// ========================================

export async function getCustomers(req, res) {
  try {
    const workspaceId = req.user.workspaceId;

    const customers = await db.orm.public.Customer
      .where({ workspaceId })
      .all()
      .toArray();

    return res.status(200).json({
      status: 'success',
      count: customers.length,
      customers,
    });
  } catch (error) {
    console.error('Get customers error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve customers',
    });
  }
}

// ========================================
// GET ONE CUSTOMER
// ========================================

export async function getCustomer(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid customer ID',
      });
    }

    const customer = await db.orm.public.Customer
      .where({ id, workspaceId })
      .first();

    if (!customer) {
      return res.status(404).json({
        status: 'error',
        message: 'Customer not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      customer,
    });
  } catch (error) {
    console.error('Get customer error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to retrieve customer',
    });
  }
}

// ========================================
// CREATE CUSTOMER
// ========================================

export async function createCustomer(req, res) {
  try {
    const validation = customerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid customer data',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const workspaceId = req.user.workspaceId;

    const customer = await db.orm.public.Customer.create({
      ...validation.data,
      workspaceId,
    });

    return res.status(201).json({
      status: 'success',
      message: 'Customer created successfully',
      customer,
    });
  } catch (error) {
    console.error('Create customer error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to create customer',
    });
  }
}

// ========================================
// UPDATE CUSTOMER
// ========================================

export async function updateCustomer(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid customer ID',
      });
    }

    const validation = updateCustomerSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid customer data',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const customer = await db.orm.public.Customer
      .where({ id, workspaceId })
      .updateFirst(validation.data);

    if (!customer) {
      return res.status(404).json({
        status: 'error',
        message: 'Customer not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Customer updated successfully',
      customer,
    });
  } catch (error) {
    console.error('Update customer error:', error);

    return res.status(500).json({
      status: 'error',
      message: 'Failed to update customer',
    });
  }
}

// ========================================
// DELETE CUSTOMER
// ========================================

export async function deleteCustomer(req, res) {
  try {
    const id = Number(req.params.id);
    const workspaceId = req.user.workspaceId;

    if (!Number.isInteger(id) || id <= 0) {
      return res.status(400).json({
        status: 'error',
        message: 'Invalid customer ID',
      });
    }

    // Check if customer has related sales (prevents FK violation)
    const relatedSales = await db.orm.public.Sale
      .where({ customerId: id, workspaceId })
      .all()
      .toArray();

    if (relatedSales.length > 0) {
      return res.status(409).json({
        status: 'error',
        message: 'لا يمكن حذف العميل لوجود مبيعات مرتبطة به',
        count: relatedSales.length,
      });
    }

    const customer = await db.orm.public.Customer
      .where({ id, workspaceId })
      .deleteFirst();

    if (!customer) {
      return res.status(404).json({
        status: 'error',
        message: 'Customer not found',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'Customer deleted successfully',
    });
  } catch (error) {
    console.error('Delete customer error:', error);

    // Fallback: handle FK constraint error
    if (
      error.code === 'P2003' ||
      String(error.message).includes('foreign key') ||
      String(error.message).includes('violates foreign key constraint')
    ) {
      return res.status(409).json({
        status: 'error',
        message: 'لا يمكن حذف العميل لوجود مبيعات مرتبطة به',
      });
    }

    return res.status(500).json({
      status: 'error',
      message: 'Failed to delete customer',
    });
  }
}
