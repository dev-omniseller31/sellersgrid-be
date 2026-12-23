import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Review against the exact target DB before production rollout.
 * Creates organizations/memberships if not yet installed, and adds a separate
 * email-invitation workflow without requiring the invitee to have a user row.
 * Timestamp is later than InitAuthSchema1795641141101.
 */
export class OrganizationsMembershipInvitations1797900000000 implements MigrationInterface {
    name = 'OrganizationsMembershipInvitations1797900000000';

    async up(q: QueryRunner): Promise<void> {
        await q.query(`DO $$ BEGIN
      CREATE TYPE "organization_type_enum" AS ENUM ('SELLER','COMPANY');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
        await q.query(`DO $$ BEGIN
      CREATE TYPE "organization_role_enum" AS ENUM ('OWNER','MANAGER','ASSOCIATE','EXECUTIVE');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
        await q.query(`DO $$ BEGIN
      CREATE TYPE "membership_status_enum" AS ENUM ('INVITED','ACTIVE','DISABLED');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);
        await q.query(`DO $$ BEGIN
      CREATE TYPE "organization_invitation_status_enum" AS ENUM ('PENDING','ACCEPTED','REVOKED','EXPIRED');
    EXCEPTION WHEN duplicate_object THEN NULL; END $$;`);

        await q.query(`CREATE TABLE IF NOT EXISTS "organizations" (
      "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      "name" varchar(120) NOT NULL,
      "type" organization_type_enum NOT NULL,
      "owner_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
      "is_active" boolean NOT NULL DEFAULT TRUE,
      "is_verified" boolean NOT NULL DEFAULT FALSE,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`);
        await q.query(`CREATE INDEX IF NOT EXISTS "idx_organizations_owner"
      ON "organizations" ("owner_user_id")`);

        await q.query(`CREATE TABLE IF NOT EXISTS "memberships" (
      "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
      "user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE CASCADE,
      "role" organization_role_enum NOT NULL,
      "status" membership_status_enum NOT NULL DEFAULT 'INVITED',
      "reports_to_membership_id" uuid NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now(),
      CONSTRAINT "uq_memberships_organization_user" UNIQUE ("organization_id", "user_id")
    )`);
        await q.query(`CREATE INDEX IF NOT EXISTS "idx_memberships_user_status"
      ON "memberships" ("user_id", "status")`);
        await q.query(`CREATE INDEX IF NOT EXISTS "idx_memberships_org_status"
      ON "memberships" ("organization_id", "status")`);

        // Same-organization reporting manager enforced at the DB layer, including
        // when another writer bypasses the NestJS service.
        await q.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='uq_memberships_id_org') THEN
        ALTER TABLE "memberships" ADD CONSTRAINT "uq_memberships_id_org"
          UNIQUE ("id", "organization_id");
      END IF;
    END $$;`);
        await q.query(`DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='fk_memberships_reports_same_org') THEN
        ALTER TABLE "memberships" ADD CONSTRAINT "fk_memberships_reports_same_org"
          FOREIGN KEY ("reports_to_membership_id", "organization_id")
          REFERENCES "memberships"("id", "organization_id") ON DELETE NO ACTION;
      END IF;
    END $$;`);

        await q.query(`CREATE TABLE IF NOT EXISTS "organization_invitations" (
      "id" uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
      "organization_id" uuid NOT NULL REFERENCES "organizations"("id") ON DELETE CASCADE,
      "email" varchar(254) NOT NULL,
      "role" organization_role_enum NOT NULL,
      "status" organization_invitation_status_enum NOT NULL DEFAULT 'PENDING',
      "token_hash" varchar(64) NOT NULL,
      "invited_by_user_id" uuid NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
      "reports_to_membership_id" uuid NULL REFERENCES "memberships"("id") ON DELETE SET NULL,
      "expires_at" timestamptz NOT NULL,
      "last_sent_at" timestamptz NULL,
      "accepted_at" timestamptz NULL,
      "accepted_by_user_id" uuid NULL REFERENCES "users"("id") ON DELETE SET NULL,
      "created_at" timestamptz NOT NULL DEFAULT now(),
      "updated_at" timestamptz NOT NULL DEFAULT now()
    )`);
        await q.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_invitations_token_hash"
      ON "organization_invitations" ("token_hash")`);
        await q.query(`CREATE INDEX IF NOT EXISTS "idx_org_invitations_org_status"
      ON "organization_invitations" ("organization_id", "status")`);
        await q.query(`CREATE INDEX IF NOT EXISTS "idx_org_invitations_recipient"
      ON "organization_invitations" ("email", "status")`);
        await q.query(`CREATE UNIQUE INDEX IF NOT EXISTS "uq_org_invitations_pending_email"
      ON "organization_invitations" ("organization_id", lower("email"))
      WHERE "status" = 'PENDING'`);
    }

    async down(q: QueryRunner): Promise<void> {
        // Intentionally conservative for mixed deployments where organizations /
        // memberships may predate this migration. Do not destroy production orgs.
        await q.query(`DROP TABLE IF EXISTS "organization_invitations"`);
        await q.query(`DROP TYPE IF EXISTS "organization_invitation_status_enum"`);
        // Organizations/memberships are preserved; manually plan their removal only
        // on an isolated test database. This rollback is intentionally partial.
    }
}
