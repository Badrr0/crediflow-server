#!/usr/bin/env -S node
import type { Contract as End } from '../../snapshots/54bb6dbd41d3517ffa1f3d23a6a5ffc41b9bc5e7c37e19bf6d7e8483aae02833/contract';
import endContract from '../../snapshots/54bb6dbd41d3517ffa1f3d23a6a5ffc41b9bc5e7c37e19bf6d7e8483aae02833/contract.json' with { type: 'json' };
import type { Contract as Start } from '../../snapshots/6baa8a539328172dcaeaa0829a53abe1cb1887426d8f26871fa7ba104145526d/contract';
import startContract from '../../snapshots/6baa8a539328172dcaeaa0829a53abe1cb1887426d8f26871fa7ba104145526d/contract.json' with { type: 'json' };
import {
  Migration,
  MigrationCLI,
  col,
  fn,
  lit,
  primaryKey,
  sql,
} from '@prisma/orm-postgres/migration';

export default class M extends Migration<Start, End> {
  override readonly startContractJson = startContract;
  override readonly endContractJson = endContract;

  override get operations() {
    return [
      this.createTable({
        schema: 'public',
        table: 'Subscription',
        columns: [
          col('createdAt', 'timestamptz(3)', {
            notNull: true,
            default: fn(sql`now()`),
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('currency', 'text', {
            notNull: true,
            default: lit('MAD'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('durationDays', 'int4', {
            notNull: true,
            default: lit(31),
            codecRef: { codecId: 'pg/int4@1' },
          }),
          col('endDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('id', 'SERIAL', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
          col('price', 'numeric(12,2)', {
            notNull: true,
            default: lit('150.00'),
            codecRef: { codecId: 'pg/numeric@1', typeParams: { precision: 12, scale: 2 } },
          }),
          col('startDate', 'timestamptz(3)', {
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('status', 'text', {
            notNull: true,
            default: lit('PENDING'),
            codecRef: { codecId: 'pg/text@1' },
          }),
          col('updatedAt', 'timestamptz(3)', {
            notNull: true,
            codecRef: { codecId: 'pg/timestamptz-date@1', typeParams: { precision: 3 } },
          }),
          col('workspaceId', 'int4', { notNull: true, codecRef: { codecId: 'pg/int4@1' } }),
        ],
        constraints: [primaryKey(['id'])],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Subscription',
        index: 'Subscription_workspaceId_endDate_idx_ab97fd47',
        columns: ['workspaceId', 'endDate'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Subscription',
        index: 'Subscription_workspaceId_idx_ba65f874',
        columns: ['workspaceId'],
      }),
      this.createIndex({
        schema: 'public',
        table: 'Subscription',
        index: 'Subscription_workspaceId_status_idx_76d68132',
        columns: ['workspaceId', 'status'],
      }),
      this.addForeignKey({
        schema: 'public',
        table: 'Subscription',
        foreignKey: {
          name: 'Subscription_workspaceId_fkey',
          columns: ['workspaceId'],
          references: { schema: 'public', table: 'Workspace', columns: ['id'] },
        },
      }),
    ];
  }
}

MigrationCLI.run(import.meta.url, M);
