-- AlterTable
ALTER TABLE "Announcement" ADD COLUMN "audience" TEXT NOT NULL DEFAULT 'everyone';
ALTER TABLE "Announcement" ADD COLUMN "newUserDays" INTEGER NOT NULL DEFAULT 14;

-- Annonce de bienvenue par défaut : publiée, réservée aux comptes créés depuis 14 jours. L'administration peut la modifier, la terminer ou la remplacer.
INSERT INTO "Announcement" ("id", "title", "body", "linkUrl", "linkLabel", "newTab", "status", "publishedAt", "audience", "newUserDays", "createdBy", "createdAt", "updatedAt")
VALUES (
  'welcomedefault',
  'Welcome to Deplay',
  'Publish a website from a Git repository or a folder and get a public address in about a minute. You can also run a web service, open a shell or keep files in a bucket.' || char(10) || char(10) || 'Press Ctrl+K (⌘K on Mac) anywhere to search and jump to any page.',
  '/new/website',
  'Create your first project',
  false,
  'published',
  CURRENT_TIMESTAMP,
  'new',
  14,
  'system',
  CURRENT_TIMESTAMP,
  CURRENT_TIMESTAMP
);
