-- Texte de l'annonce de bienvenue : comment utiliser la plateforme. Remplacé seulement si l'administration ne l'a pas modifié.
UPDATE "Announcement"
SET "body" = 'Deplay publishes your project at a public HTTPS address in about a minute.' || char(10) || char(10) ||
  '1. Import a GitHub repository, upload a folder, or run npx deplay-cli deploy from your terminal.' || char(10) ||
  '2. Check the detected settings and press Deploy: the build streams live.' || char(10) ||
  '3. Open your address. Add your own domain, deploy on every push and get alerts if your site goes down.' || char(10) || char(10) ||
  'Press Ctrl+K (⌘K on Mac) anywhere to search and jump to any page.',
  "title" = 'Welcome to Deplay',
  "linkLabel" = 'Create your first project'
WHERE "id" = 'welcomedefault'
  AND "body" LIKE 'Publish a website from a Git repository or a folder%';
