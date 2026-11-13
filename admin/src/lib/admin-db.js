// D1 queries for the admin. All SQL lives in this file; routes never build SQL.

/** The active admin_users row for an email, or null. */
export const getAdminUser = (db, email) =>
  db.prepare(`SELECT id, email, name, role, active FROM admin_users WHERE email = ? AND active = 1`).bind(email).first();
