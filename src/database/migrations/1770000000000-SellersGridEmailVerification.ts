import { MigrationInterface, QueryRunner } from 'typeorm';

/** Review against your actual schema before applying to AWS RDS. */
export class SellersGridEmailVerification1770000000000 implements MigrationInterface {
  name = 'SellersGridEmailVerification1770000000000';

  async up(q: QueryRunner): Promise<void> {
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "phone_e164" varchar(16)`);
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "registration_business_name" varchar(120)`);
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_accepted_at" timestamptz`);
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "terms_version" varchar(32)`);
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verification_required" boolean NOT NULL DEFAULT false`);
    await q.query(`ALTER TABLE "users" ADD COLUMN IF NOT EXISTS "email_verified_at" timestamptz`);
    await q.query(`ALTER TABLE "refresh_sessions" ADD COLUMN IF NOT EXISTS "remember_me" boolean NOT NULL DEFAULT false`);
    await q.query(`
      CREATE TABLE IF NOT EXISTS "email_verifications" (
        "id" uuid PRIMARY KEY,
        "user_id" uuid NOT NULL UNIQUE,
        "ticket_hash" varchar(64) NOT NULL UNIQUE,
        "otp_hash" varchar(64) NOT NULL,
        "expires_at" timestamptz NOT NULL,
        "resend_available_at" timestamptz NOT NULL,
        "attempt_count" integer NOT NULL DEFAULT 0,
        "consumed_at" timestamptz NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "fk_email_verification_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);
  }

  async down(q: QueryRunner): Promise<void> {
    await q.query(`DROP TABLE IF EXISTS "email_verifications"`);
    await q.query(`ALTER TABLE "refresh_sessions" DROP COLUMN IF EXISTS "remember_me"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "email_verified_at"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "email_verification_required"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "terms_version"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "terms_accepted_at"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "registration_business_name"`);
    await q.query(`ALTER TABLE "users" DROP COLUMN IF EXISTS "phone_e164"`);
  }
}
