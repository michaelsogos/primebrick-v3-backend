-- KMS CEREMONY COPY RE-RATIFICATION (user verbatim 2026-12-20 midday, prova
-- del 9): the first rail step is the ACT of sending the key parts — never
-- the bare noun of the recipients ("Custodi" nello step "Invia le chiavi");
-- the recipient placeholder names what actually travels — a PART OF THE KEY
-- ("Una parte della chiave verrà inviata a questo indirizzo"), never the
-- recovery-piece jargon. Copy doctrine: what the thing does for the user.

UPDATE system.translations SET value = 'Send the keys', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'en-GB';
UPDATE system.translations SET value = 'Send the keys', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'en-US';
UPDATE system.translations SET value = 'Invia le chiavi', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'it-IT';
UPDATE system.translations SET value = 'Envoyer les clés', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'fr-FR';
UPDATE system.translations SET value = 'Enviar las claves', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'es-ES';
UPDATE system.translations SET value = 'Schlüssel senden', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'de-DE';
UPDATE system.translations SET value = 'Enviar as chaves', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.step_recipients' AND language = 'pt-PT';

UPDATE system.translations SET value = 'A part of the key will be sent to this address', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'en-GB';
UPDATE system.translations SET value = 'A part of the key will be sent to this address', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'en-US';
UPDATE system.translations SET value = 'Una parte della chiave verrà inviata a questo indirizzo', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'it-IT';
UPDATE system.translations SET value = 'Une partie de la clé sera envoyée à cette adresse', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'fr-FR';
UPDATE system.translations SET value = 'Una parte de la clave se enviará a esta dirección', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'es-ES';
UPDATE system.translations SET value = 'Ein Teil des Schlüssels wird an diese Adresse gesendet', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'de-DE';
UPDATE system.translations SET value = 'Uma parte da chave será enviada para este endereço', updated_at = now(), updated_by = 'migration-kms-ceremony-copy-midday' WHERE key = 'system.settings.custody.dialog.recipient_hint' AND language = 'pt-PT';
