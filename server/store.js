import fs from 'node:fs';
import path from 'node:path';

process.removeAllListeners('warning'); process.on('warning', (w) => { if (!/SQLite/.test(w.message)) console.warn(w); }); // module intégré, signalé « expérimental » par Node
const { DatabaseSync } = await import('node:sqlite');

/** Base locale : une ligne par partie analysée, ses erreurs, ses mesures et le programme d'entraînement. */
export class Store {
  constructor(dataDir) {
    fs.mkdirSync(dataDir, { recursive: true });
    this.db = new DatabaseSync(path.join(dataDir, 'riftwise.db'));
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON;
      CREATE TABLE IF NOT EXISTS games(id TEXT PRIMARY KEY, account TEXT, date INTEGER, patch TEXT, queue TEXT, queue_id INTEGER, champ INTEGER, role TEXT, opp INTEGER, win INTEGER, duration REAL, source TEXT, engine INTEGER, usable INTEGER, report TEXT);
      CREATE INDEX IF NOT EXISTS games_date ON games(account, date DESC);
      CREATE TABLE IF NOT EXISTS errors(game TEXT REFERENCES games(id) ON DELETE CASCADE, key TEXT, count INTEGER, cost INTEGER, severity INTEGER, confidence REAL, PRIMARY KEY(game, key));
      CREATE TABLE IF NOT EXISTS metrics(game TEXT REFERENCES games(id) ON DELETE CASCADE, key TEXT, value REAL, PRIMARY KEY(game, key));
      CREATE TABLE IF NOT EXISTS exercises(id INTEGER PRIMARY KEY, account TEXT, key TEXT, level INTEGER, baseline REAL, target REAL, started INTEGER, ended INTEGER, state TEXT);
      CREATE TABLE IF NOT EXISTS quiz(account TEXT, game TEXT, qid TEXT, kind TEXT, choice TEXT, result REAL, did REAL, at INTEGER, PRIMARY KEY(account, game, qid));
      CREATE TABLE IF NOT EXISTS quiz_sessions(id INTEGER PRIMARY KEY, account TEXT, mode TEXT, started INTEGER, ended INTEGER, items TEXT);`);
  }
  has(id, engine) { return Boolean(this.db.prepare('SELECT 1 FROM games WHERE id=? AND engine=?').get(id, engine)); }
  get(id, engine) { const r = this.db.prepare('SELECT report FROM games WHERE id=? AND engine=?').get(id, engine); return r ? JSON.parse(r.report) : null; }
  save(a, { account, queueId, engine }) {
    const usable = !a.unsupported && a.duration >= 900 && a.win !== null ? 1 : 0;
    this.db.exec('BEGIN');
    try {
      this.db.prepare('DELETE FROM games WHERE id=?').run(a.id);
      this.db.prepare('INSERT INTO games VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run(a.id, account || null, Math.round(a.date || 0), a.patch || null, a.queue || null, queueId ?? null, a.me?.champ.key ?? null, a.me?.role ?? null, a.opponent?.champ.key ?? null, a.win === null ? null : Number(a.win), a.duration, a.source, engine, usable, JSON.stringify(a));
      const e = this.db.prepare('INSERT INTO errors VALUES(?,?,?,?,?,?)'); for (const f of [...(a.coach?.findings || []), ...(a.coach?.minor || [])]) e.run(a.id, f.key, f.count, f.cost, f.severity, f.conf);
      const m = this.db.prepare('INSERT INTO metrics VALUES(?,?,?)'); for (const [k, v] of Object.entries(a.coach?.metrics || {})) if (Number.isFinite(v)) m.run(a.id, k, v);
      this.db.exec('COMMIT');
    } catch (err) { this.db.exec('ROLLBACK'); throw err; }
  }
  /** Parties exploitables, de la plus récente à la plus ancienne. Les parties d'un autre compte sont exclues. */
  games(account, { limit = 200, queueId = null, champ = null, role = null, since = 0 } = {}) {
    const w = ['usable=1', '(account=? OR account IS NULL)', 'date>=?']; const v = [account ?? '', since];
    for (const [col, x] of [['queue_id', queueId], ['champ', champ], ['role', role]]) if (x !== null) { w.push(`${col}=?`); v.push(x); }
    return this.db.prepare(`SELECT report FROM games WHERE ${w.join(' AND ')} ORDER BY date DESC LIMIT ?`).all(...v, limit).map((r) => JSON.parse(r.report));
  }
  count(account) { return this.db.prepare('SELECT count(*) n FROM games WHERE usable=1 AND (account=? OR account IS NULL)').get(account ?? '').n; }
  choices(account) { return this.db.prepare('SELECT champ, role, count(*) n FROM games WHERE usable=1 AND (account=? OR account IS NULL) GROUP BY champ, role ORDER BY n DESC').all(account ?? ''); }
  exercises(account) { return this.db.prepare('SELECT * FROM exercises WHERE account=? ORDER BY started DESC, id DESC').all(account ?? ''); }
  addExercise(account, x) { return Number(this.db.prepare('INSERT INTO exercises(account,key,level,baseline,target,started,state) VALUES(?,?,?,?,?,?,?)').run(account ?? '', x.key, x.level, x.baseline, x.target, x.started, 'en cours').lastInsertRowid); }
  endExercise(id, state) { this.db.prepare('UPDATE exercises SET state=?, ended=? WHERE id=? AND ended IS NULL').run(state, Date.now(), id); }
  /** Sessions de quiz : la dernière est reprise telle quelle, même après avoir fermé l'appli. */
  session(account) { const r = this.db.prepare('SELECT * FROM quiz_sessions WHERE account=? ORDER BY id DESC LIMIT 1').get(account ?? ''); return r ? { ...r, items: JSON.parse(r.items) } : null; }
  sessions(account, limit = 8) { return this.db.prepare('SELECT * FROM quiz_sessions WHERE account=? AND ended IS NOT NULL ORDER BY id DESC LIMIT ?').all(account ?? '', limit).map((r) => ({ ...r, items: JSON.parse(r.items) })); }
  addSession(account, mode, items) { this.db.prepare('DELETE FROM quiz_sessions WHERE account=? AND ended IS NULL').run(account ?? ''); this.db.prepare('INSERT INTO quiz_sessions(account,mode,started,items) VALUES(?,?,?,?)').run(account ?? '', mode, Date.now(), JSON.stringify(items)); }
  saveSession(s) { this.db.prepare('UPDATE quiz_sessions SET items=?, ended=? WHERE id=?').run(JSON.stringify(s.items), s.ended ?? null, s.id); }
  answers(account) { return this.db.prepare('SELECT * FROM quiz WHERE account=? ORDER BY at DESC').all(account ?? ''); }
  answer(account, a) { this.db.prepare('INSERT OR REPLACE INTO quiz VALUES(?,?,?,?,?,?,?,?)').run(account ?? '', a.game, a.qid, a.kind, a.choice, a.result, a.did, Date.now()); }
  /** Bilan face à chaque adversaire direct. */
  versus(account) { return Object.fromEntries(this.db.prepare('SELECT opp, count(*) n, sum(win) w FROM games WHERE usable=1 AND opp IS NOT NULL AND (account=? OR account IS NULL) GROUP BY opp').all(account ?? '').map((r) => [r.opp, { games: r.n, wins: r.w }])); }
  /** Bilan avec un champion, parties courtes et longues (25 min). */
  byLength(account, champ) { return this.db.prepare('SELECT duration >= 1500 AS long, count(*) n, sum(win) w FROM games WHERE usable=1 AND champ=? AND (account=? OR account IS NULL) GROUP BY long').all(champ, account ?? '').map((r) => ({ long: Boolean(r.long), games: r.n, wins: r.w })); }
  close() { try { this.db.close(); } catch { /* déjà fermée */ } }
}
