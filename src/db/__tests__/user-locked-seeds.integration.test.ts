/**
 * USER_LOCKED seed contract — live DB integration spec.
 *
 * This spec is intentionally database-backed: seeds are domain data, so the
 * definitive proof is the migrated database state, not the patch text.
 * RED until the signed migration patch is applied.
 */

import "dotenv/config";
import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { Pool } from "pg";
import { extJsonParse } from "@primebrick/sdk";

const pool = new Pool({ connectionString: process.env.DATABASE_URL });

const LANGUAGES = ["de-DE", "en-GB", "en-US", "es-ES", "fr-FR", "it-IT", "pt-PT"] as const;
const MIGRATION_ACTOR = "migration-user-locked-language";

const EVENT_VALUES: Record<string, Record<(typeof LANGUAGES)[number], string>> = {
  "app.events.user_locked.label": {
    "de-DE": "Benutzer gesperrt",
    "en-GB": "User locked",
    "en-US": "User locked",
    "es-ES": "Usuario bloqueado",
    "fr-FR": "Utilisateur verrouillé",
    "it-IT": "Utente bloccato",
    "pt-PT": "Utilizador bloqueado",
  },
  "app.events.user_locked.desc": {
    "de-DE": "Ein Benutzerkonto wurde nach wiederholten fehlgeschlagenen Anmeldeversuchen gesperrt.",
    "en-GB": "A user account was locked after repeated failed sign-in attempts.",
    "en-US": "A user account was locked after repeated failed sign-in attempts.",
    "es-ES": "Una cuenta de usuario se bloqueó tras repetidos intentos de inicio de sesión fallidos.",
    "fr-FR": "Un compte utilisateur a été verrouillé après plusieurs tentatives de connexion échouées.",
    "it-IT": "L'account utente è stato bloccato dopo ripetuti tentativi di accesso non riusciti.",
    "pt-PT": "Uma conta de utilizador foi bloqueada após tentativas repetidas de início de sessão falhadas.",
  },
};

const CONFIG_LABEL_KEY = "system.settings.config.localization.default_language_iso.label";
const CONFIG_DESC_KEY = "system.settings.config.localization.default_language_iso.description";
const CONFIG_VALUES: Record<string, Record<(typeof LANGUAGES)[number], string>> = {
  [CONFIG_LABEL_KEY]: {
    "de-DE": "Standardsprache",
    "en-GB": "Default language",
    "en-US": "Default language",
    "es-ES": "Idioma predeterminado",
    "fr-FR": "Langue par défaut",
    "it-IT": "Lingua predefinita",
    "pt-PT": "Idioma predefinido",
  },
  [CONFIG_DESC_KEY]: {
    "de-DE": "Standardsprache, die als Fallback für die Benutzeroberfläche und Mitteilungen verwendet wird.",
    "en-GB": "Default language used as fallback for the UI and communications.",
    "en-US": "Default language used as fallback for the UI and communications.",
    "es-ES": "Idioma predeterminado usado como fallback para la interfaz y las comunicaciones.",
    "fr-FR": "Langue par défaut utilisée comme solution de repli pour l’interface et les communications.",
    "it-IT": "Lingua predefinita usata come fallback per l'interfaccia e le comunicazioni.",
    "pt-PT": "Idioma predefinido usado como fallback para a interface e as comunicações.",
  },
};

let configRows: any[] = [];
let auditRows: any[] = [];
let publicTranslationRows: any[] = [];
let systemTranslationRows: any[] = [];
let misplacedRows: any[] = [];

beforeAll(async () => {
  configRows = (
    await pool.query(
      `SELECT uuid::text, key, value, type, type_config, label_key, description_key, reserved, group_key,
              created_by, updated_by, version, deleted_at
         FROM system.config_entries
        WHERE key = 'default_language_iso'`,
    )
  ).rows;
  auditRows = (
    await pool.query(
      `SELECT a.entity_uuid::text, a.action, a.changed_by, a.version, a.delta
         FROM system.config_entries_audit a
         JOIN system.config_entries c ON c.uuid = a.entity_uuid
        WHERE c.key = 'default_language_iso'`,
    )
  ).rows;
  publicTranslationRows = (
    await pool.query(
      `SELECT key, language, value, created_by, updated_by, version, deleted_at
         FROM public.translations
        WHERE key IN ('app.events.user_locked.label', 'app.events.user_locked.desc')
        ORDER BY key, language`,
    )
  ).rows;
  systemTranslationRows = (
    await pool.query(
      `SELECT key, language, value, created_by, updated_by, version, deleted_at
         FROM system.translations
        WHERE key IN ($1, $2)
        ORDER BY key, language`,
      [CONFIG_LABEL_KEY, CONFIG_DESC_KEY],
    )
  ).rows;
  misplacedRows = (
    await pool.query(
      `SELECT 'public' AS schema, key, language FROM public.translations
        WHERE key IN ($1, $2)
       UNION ALL
       SELECT 'system' AS schema, key, language FROM system.translations
        WHERE key IN ('app.events.user_locked.label', 'app.events.user_locked.desc')`,
      [CONFIG_LABEL_KEY, CONFIG_DESC_KEY],
    )
  ).rows;
});

afterAll(async () => {
  await pool.end();
});

describe("USER_LOCKED seed migration", () => {
  it("seeds default_language_iso as the global editable system fallback language", () => {
    expect(configRows).toHaveLength(1);
    const row = configRows[0];
    expect(row).toMatchObject({
      key: "default_language_iso",
      value: "en-US",
      type: "string",
      label_key: CONFIG_LABEL_KEY,
      description_key: CONFIG_DESC_KEY,
      reserved: true,
      group_key: "system_settings",
      created_by: MIGRATION_ACTOR,
      updated_by: MIGRATION_ACTOR,
      version: 1,
      deleted_at: null,
    });
    expect(extJsonParse(row.type_config)).toEqual({
      validation: {
        required: true,
        rules: {
          regex: {
            pattern: "^(de-DE|en-GB|en-US|es-ES|fr-FR|it-IT|pt-PT)$",
          },
        },
      },
    });
  });

  it("writes the mandatory audit row for the SQL-seeded config entry", () => {
    expect(auditRows).toHaveLength(1);
    const audit = auditRows[0];
    expect(audit).toMatchObject({
      entity_uuid: configRows[0]?.uuid,
      action: "INSERT",
      changed_by: MIGRATION_ACTOR,
      version: 1,
    });
    expect(audit.delta?.key?.new).toBe("default_language_iso");
    expect(audit.delta?.value?.new).toBe("en-US");
    expect(audit.delta?.reserved?.new).toBe(true);
  });

  it("seeds USER_LOCKED event label and description in public app translations for all seven languages", () => {
    expect(publicTranslationRows).toHaveLength(14);
    for (const [key, byLanguage] of Object.entries(EVENT_VALUES)) {
      for (const language of LANGUAGES) {
        const row = publicTranslationRows.find((r) => r.key === key && r.language === language);
        expect(row, `${key}/${language}`).toMatchObject({
          value: byLanguage[language],
          created_by: MIGRATION_ACTOR,
          updated_by: MIGRATION_ACTOR,
          version: 1,
          deleted_at: null,
        });
      }
    }
  });

  it("seeds default-language admin copy in system translations for all seven languages", () => {
    expect(systemTranslationRows).toHaveLength(14);
    for (const [key, byLanguage] of Object.entries(CONFIG_VALUES)) {
      for (const language of LANGUAGES) {
        const row = systemTranslationRows.find((r) => r.key === key && r.language === language);
        expect(row, `${key}/${language}`).toMatchObject({
          value: byLanguage[language],
          created_by: MIGRATION_ACTOR,
          updated_by: MIGRATION_ACTOR,
          version: 1,
          deleted_at: null,
        });
      }
    }
  });

  it("keeps app and system translation namespaces segregated", () => {
    expect(misplacedRows).toEqual([]);
  });
});
