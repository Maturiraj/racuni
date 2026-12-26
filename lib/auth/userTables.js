// Tablice s podacima korisnika, za izvoz na /racun.
//
// Popis se izvodi iz migracija: `node __tests__/racuni/tablice-korisnika.mjs` u
// sastavljenoj aplikaciji. Test user-tables.test.js pada kad migracija doda
// tablicu povezanu s korisnikom koje ovdje nema.
//
//   column — kolona s id-em korisnika (ili put do nje preko roditeljske tablice)
//   key    — primarni ključ, za stabilno čitanje po stranicama
//   omit   — tehničke tajne i pomoćna polja koja ne idu u izvoz

export const EXPORT_TABLES = Object.freeze([
  { table: 'profiles', column: 'id', key: ['id'] },
  { table: 'account_roles', column: 'user_id', key: ['user_id'] },
  { table: 'subscriptions', column: 'user_id', key: ['id'] },

  { table: 'family_accounts', column: 'created_by', key: ['id'] },
  { table: 'family_members', column: 'user_id', key: ['user_id'] },
  { table: 'family_invites', column: 'created_by', key: ['id'], omit: ['token_hash'] },
  { table: 'family_invite_log', column: 'user_id', key: ['created_at'] },
  { table: 'parent_children', name: 'parent_children_kao_roditelj', column: 'parent_id', key: ['id'] },
  { table: 'parent_children', name: 'parent_children_kao_dijete', column: 'child_id', key: ['id'] },
  { table: 'parent_preferences', column: 'parent_id', key: ['parent_id'] },

  { table: 'study_plans', column: 'user_id', key: ['id'] },
  { table: 'plan_weeks', select: '*, study_plans!inner(user_id)', column: 'study_plans.user_id', key: ['id'], omit: ['study_plans'] },
  { table: 'progress_log', column: 'user_id', key: ['id'] },
  { table: 'checklist_config', column: 'user_id', key: ['user_id'] },
  { table: 'checklist_progress', column: 'user_id', key: ['user_id', 'item_id'] },
  { table: 'chapter_progress', column: 'user_id', key: ['id'] },
  { table: 'user_predmet_progress', column: 'user_id', key: ['id'] },
  { table: 'activity_events', column: 'user_id', key: ['id'] },

  { table: 'sim_progress', column: 'user_id', key: ['id'] },
  { table: 'simulator_attempts', column: 'user_id', key: ['id'] },
  { table: 'simulator_sessions', column: 'user_id', key: ['id'] },
  { table: 'discere_sim_state', column: 'user_id', key: ['user_id', 'subject'] },
  { table: 'discere_answer_events', column: 'user_id', key: ['id'] },
  { table: 'game_sessions', column: 'user_id', key: ['id'] },
  { table: 'game_question_reports', column: 'user_id', key: ['id'] },
  { table: 'game_user_migrations', column: 'user_id', key: ['user_id', 'migration_version'] },
  { table: 'learning_attempt_events', column: 'user_id', key: ['id'] },
  { table: 'user_concept_mastery', column: 'user_id', key: ['user_id', 'concept_id'] },

  { table: 'user_prijemni_scores', column: 'user_id', key: ['id'] },
  { table: 'user_target_studiji', column: 'user_id', key: ['id'] },
  { table: 'user_compare_sets', column: 'user_id', key: ['id'] },
  { table: 'free_study_choice', column: 'user_id', key: ['user_id'] },
  { table: 'kb_reports', column: 'user_id', key: ['answer_id', 'user_id'] },
  { table: 'ai_briefings', column: 'user_id', key: ['id'] },
  { table: 'reminders', column: 'user_id', key: ['id'] },
  { table: 'push_subscriptions', column: 'user_id', key: ['id'], omit: ['p256dh', 'auth_key'] },

  { table: 'prijemni_events', column: 'user_id', key: ['id'] },
  { table: 'analytics_events', column: 'user_id', key: ['id'] },
  { table: 'paywall_events', column: 'user_id', key: ['id'] },
  { table: 'ab_assignments', column: 'user_id', key: ['id'] },
  { table: 'ai_rate_limit', column: 'user_id', key: ['user_id', 'route'] },
  { table: 'ai_usage_events', column: 'user_id', key: ['request_id'] },
  { table: 'ai_usage_monthly', column: 'user_id', key: ['user_id', 'period'] },
  { table: 'ai_usage_reservations', column: 'user_id', key: ['request_id'] },
])

// rank_list_subscriptions nije vezana uz račun nego uz adresu. Dok registracija ne
// traži potvrdu emaila, adresa računa može biti tuđa, pa se ta prijava ne izvozi.

/** Veze na korisnika koje namjerno ne izvozimo, s razlogom. */
export const NOT_EXPORTED = Object.freeze({
  'account_deletion_codes.user_id': 'otisak kratkotrajnog koda za brisanje računa',
  'push_deadline_log.push_subscriptions': 'tehnički zapis da je podsjetnik već poslan',
  'pragovi.last_verified_by': 'administratorski trag na javnom podatku',
  'pragovi_audit.changed_by': 'administratorski trag na javnom podatku',
  'pragovi_staging.reviewed_by': 'administratorski trag na javnom podatku',
})
