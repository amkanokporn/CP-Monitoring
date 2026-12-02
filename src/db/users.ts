import { eq, sql } from 'drizzle-orm';
import { db } from './index.ts';
import { users } from './schema.ts';

export type UserRole = 'admin' | 'engineer' | 'operator' | 'viewer';

export const VALID_ROLES: UserRole[] = ['admin', 'engineer', 'operator', 'viewer'];

export async function getOrCreateUser(
  uid: string,
  email: string,
  displayName?: string | null
) {
  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, uid))
      .limit(1);

    if (existing[0]) {
      const [updated] = await db
        .update(users)
        .set({
          email,
          displayName: displayName ?? existing[0].displayName,
        })
        .where(eq(users.uid, uid))
        .returning();
      return updated;
    }

    // Bootstrap: if no admin exists yet in PostgreSQL, assign 'admin' to the first signed-in user
    const adminCountRows = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(users)
      .where(eq(users.role, 'admin'));
    const hasAdmin = (adminCountRows[0]?.count ?? 0) > 0;
    const assignedRole: UserRole = hasAdmin ? 'operator' : 'admin';

    const result = await db
      .insert(users)
      .values({
        uid,
        email,
        displayName: displayName ?? null,
        role: assignedRole,
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: {
          email,
          displayName: displayName ?? null,
        },
      })
      .returning();

    return result[0];
  } catch (error) {
    console.error('Database user upsert failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export async function listUsers() {
  try {
    return await db.select().from(users).orderBy(users.createdAt);
  } catch (error) {
    console.error('listUsers failed:', error);
    throw new Error('Failed to list users.', { cause: error });
  }
}

export async function updateUserRole(targetUid: string, role: UserRole) {
  try {
    if (role !== 'admin') {
      const admins = await db
        .select({ uid: users.uid })
        .from(users)
        .where(eq(users.role, 'admin'));
      if (admins.length <= 1 && admins.some((a) => a.uid === targetUid)) {
        throw new Error('Cannot remove the last remaining Admin user.');
      }
    }

    const [updated] = await db
      .update(users)
      .set({ role })
      .where(eq(users.uid, targetUid))
      .returning();
    return updated ?? null;
  } catch (error: unknown) {
    console.error('updateUserRole failed:', error);
    if (error instanceof Error && error.message.includes('last remaining Admin')) {
      throw error;
    }
    throw new Error('Failed to update user role.', { cause: error });
  }
}
