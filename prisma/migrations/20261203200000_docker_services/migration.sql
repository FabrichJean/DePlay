-- Web services Docker : chemin du Dockerfile et port du conteneur
ALTER TABLE "Project" ADD COLUMN "dockerfile" TEXT NOT NULL DEFAULT 'Dockerfile';
ALTER TABLE "Project" ADD COLUMN "containerPort" INTEGER;
