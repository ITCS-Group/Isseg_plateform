-- Index sur quatre clés étrangères parcourues à chaque lecture de résultats :
-- notes d'un étudiant, étudiants d'une classe pour une année, épreuves d'un
-- cours-classe, cours d'une classe. Aucune donnée modifiée.
--
-- Coût en écriture : une entrée de plus par ligne créée. Aucune de ces colonnes
-- ne change après la création. La création de l'index bloque les écritures de la
-- table pendant quelques secondes au plus : à passer hors saisie des notes.

-- CreateIndex
CREATE INDEX "Inscription_classeId_anneeId_idx" ON "Inscription"("classeId", "anneeId");

-- CreateIndex
CREATE INDEX "CoursClasse_classeId_idx" ON "CoursClasse"("classeId");

-- CreateIndex
CREATE INDEX "Epreuve_coursClasseId_idx" ON "Epreuve"("coursClasseId");

-- CreateIndex
CREATE INDEX "NoteEtudiant_inscriptionId_idx" ON "NoteEtudiant"("inscriptionId");
