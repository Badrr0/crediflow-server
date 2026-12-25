import { z } from 'zod';
import { db } from '../prisma/db.ts';

// ========================================
// VALIDATION SCHEMAS
// ========================================

const updateWorkspaceSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  currency: z.string().trim().min(3).max(3).optional(),
});

// ========================================
// GET WORKSPACE
// ========================================

export async function getWorkspace(req, res) {
  try {
    const workspaceId = req.user.workspaceId;

    const workspace = await db.orm.public.Workspace
      .where({ id: workspaceId })
      .first();

    if (!workspace) {
      return res.status(404).json({
        status: 'error',
        message: 'المتجر غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      workspace,
    });
  } catch (error) {
    console.error('GetWorkspace error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء جلب المتجر',
    });
  }
}

// ========================================
// UPDATE WORKSPACE
// ========================================

export async function updateWorkspace(req, res) {
  try {
    const workspaceId = req.user.workspaceId;

    if (req.user.role !== 'owner') {
      return res.status(403).json({
        status: 'error',
        message: 'فقط مالك المتجر يمكنه تعديل الإعدادات',
      });
    }

    const validation = updateWorkspaceSchema.safeParse(req.body);

    if (!validation.success) {
      return res.status(400).json({
        status: 'error',
        message: 'بيانات غير صحيحة',
        errors: validation.error.flatten().fieldErrors,
      });
    }

    const data = validation.data;
    const updateData = {};

    if (data.name !== undefined) updateData.name = data.name;
    if (data.currency !== undefined) {
      updateData.currency = data.currency.toUpperCase();
    }

    if (Object.keys(updateData).length === 0) {
      return res.status(400).json({
        status: 'error',
        message: 'لا توجد حقول للتحديث',
      });
    }

    const workspace = await db.orm.public.Workspace
      .where({ id: workspaceId })
      .updateFirst(updateData);

    if (!workspace) {
      return res.status(404).json({
        status: 'error',
        message: 'المتجر غير موجود',
      });
    }

    return res.status(200).json({
      status: 'success',
      message: 'تم تحديث المتجر بنجاح',
      workspace,
    });
  } catch (error) {
    console.error('UpdateWorkspace error:', error);
    return res.status(500).json({
      status: 'error',
      message: 'حدث خطأ أثناء تحديث المتجر',
    });
  }
}