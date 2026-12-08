/**
 * Set a new password for a Mino admin on the DEV Mino (scripts/mino-dev.sh), when it is forgotten.
 * Mino has no "forgot password"; this writes a new Argon2id hash (Mino's format, any parameters
 * are accepted by its CheckPassword) straight into mino.admin_users of the dev database
 * (DATABASE_URL in apps/api/.env, the same database mino-dev.sh uses).
 *
 *   MINO_NEW_PASSWORD='…' bun scripts/cms/reset-password.ts you@example.com
 *
 * Without MINO_NEW_PASSWORD it asks for the password (shown while typing).
 * Dev only: production Mino has its own database and admins.
 */
import { SQL } from "bun";

const email = process.argv[2]?.trim();
if (!email) {
	console.error("Usage: MINO_NEW_PASSWORD='…' bun scripts/cms/reset-password.ts <admin email>");
	process.exit(1);
}

const root = new URL("../../", import.meta.url).pathname;
const env = await Bun.file(`${root}apps/api/.env`).text();
const dbUrl = env.match(/^DATABASE_URL=(.*)$/m)?.[1]?.trim();
if (!dbUrl) throw new Error("DATABASE_URL not found in apps/api/.env");

const password = process.env.MINO_NEW_PASSWORD ?? prompt("New Mino password (at least 8 characters):") ?? "";
if (password.length < 8) {
	console.error("The password must be at least 8 characters.");
	process.exit(1);
}

const hash = await Bun.password.hash(password, { algorithm: "argon2id" });
const sql = new SQL(dbUrl);
try {
	const rows = await sql`
		UPDATE mino.admin_users SET password_hash = ${hash}, active = true, updated_at = now()
		WHERE lower(email) = lower(${email}) RETURNING email`;
	if (rows.length === 0) {
		const all = await sql`SELECT email FROM mino.admin_users ORDER BY id`;
		console.error(`No Mino admin ${email}. Admins: ${all.map((r: { email: string }) => r.email).join(", ") || "none"}`);
		process.exit(1);
	}
	console.log(`Password changed for ${rows[0].email}. Sign in at http://127.0.0.1:1338/admin`);
} finally {
	await sql.close();
}
