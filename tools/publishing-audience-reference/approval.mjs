import { DatabaseSync } from 'node:sqlite';
export function openApprovalProof(path) {
  const db = new DatabaseSync(path);
  db.exec(`PRAGMA busy_timeout=5000; PRAGMA journal_mode=WAL;
    CREATE TABLE IF NOT EXISTS approval(id TEXT PRIMARY KEY,state TEXT NOT NULL CHECK(state IN ('approved','publishing','published','failed')),note TEXT);`);
  return {
    close: () => db.close(),
    insert: id => db.prepare("INSERT INTO approval(id,state) VALUES(?,'approved')").run(id),
    claim: id => db.prepare("UPDATE approval SET state='publishing' WHERE id=? AND state='approved'").run(id).changes === 1,
    state: id => db.prepare('SELECT state FROM approval WHERE id=?').get(id)?.state,
    complete(id,state,note) {
      if (!['published','failed'].includes(state)) throw Error('invalid_terminal_state');
      if (db.prepare("UPDATE approval SET state=?,note=? WHERE id=? AND state='publishing'").run(state,note,id).changes !== 1) throw Error('approval_settlement_conflict');
    }
  };
}
