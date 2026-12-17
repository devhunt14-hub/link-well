import { Router, Request, Response } from 'express';
import { z } from 'zod';
import { v4 as uuidv4 } from 'uuid';
import { execute, queryAll, queryOne } from '../db/client.js';
import { requireAuth } from '../middleware/auth.js';

const router = Router();

const productSchema = z.object({
  name: z.string().min(1, 'Product/Service name is required'),
  description: z.string().optional().nullable(),
  sku: z.string().optional().nullable(),
  category: z.string().default('Service'),
  unit: z.string().default('Unit'),
  default_price: z.number().nonnegative().default(0),
  tax_rate: z.number().min(0).max(100).default(18),
});

router.get('/', requireAuth, async (req: Request, res: Response) => {
  const products = await queryAll(
    `SELECT * FROM products_services WHERE user_id = ? AND is_active = 1 ORDER BY created_at DESC`,
    [req.user!.id]
  );
  res.json({ products });
});

router.post('/', requireAuth, async (req: Request, res: Response) => {
  const parsed = productSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.errors[0]?.message || 'Invalid product data' });
    return;
  }
  const d = parsed.data;
  const id = uuidv4();
  await execute(
    `INSERT INTO products_services (id, user_id, name, description, sku, category, unit, default_price, tax_rate)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    [id, req.user!.id, d.name, d.description || null, d.sku || null, d.category, d.unit, d.default_price, d.tax_rate]
  );
  const product = await queryOne(`SELECT * FROM products_services WHERE id = ?`, [id]);
  res.status(201).json({ product });
});

router.put('/:id', requireAuth, async (req: Request, res: Response) => {
  const parsed = productSchema.partial().safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid product data' });
    return;
  }
  const d = parsed.data;
  await execute(
    `UPDATE products_services SET
      name = COALESCE(?, name),
      description = COALESCE(?, description),
      sku = COALESCE(?, sku),
      category = COALESCE(?, category),
      unit = COALESCE(?, unit),
      default_price = COALESCE(?, default_price),
      tax_rate = COALESCE(?, tax_rate),
      updated_at = datetime('now')
     WHERE id = ? AND user_id = ?`,
    [d.name ?? null, d.description ?? null, d.sku ?? null, d.category ?? null, d.unit ?? null, d.default_price ?? null, d.tax_rate ?? null, String(req.params.id), req.user!.id]
  );
  const product = await queryOne(`SELECT * FROM products_services WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  res.json({ product });
});

router.delete('/:id', requireAuth, async (req: Request, res: Response) => {
  await execute(`UPDATE products_services SET is_active = 0 WHERE id = ? AND user_id = ?`, [String(req.params.id), req.user!.id]);
  res.json({ message: 'Product/Service removed' });
});

export default router;
