// Money movements and notifications. Every balance change goes through here, inside a transaction,
// and leaves a row in the ledger (transactions table).
import { fail, fmt } from './lib.js';

export function makeServices(db, config) {
  function notify(userId, message, link = '') {
    db.run('INSERT INTO notifications (user_id, message, link) VALUES (?, ?, ?)', userId, message, link);
  }

  function ledger(userId, type, amount, description, refType = '', refId = null) {
    db.run(
      'INSERT INTO transactions (user_id, type, amount_cents, description, ref_type, ref_id) VALUES (?, ?, ?, ?, ?, ?)',
      userId, type, amount, description, refType, refId,
    );
  }

  function credit(userId, amount, type, description, refType, refId) {
    db.run('UPDATE users SET balance_cents = balance_cents + ? WHERE id = ?', amount, userId);
    ledger(userId, type, amount, description, refType, refId);
  }

  function debit(userId, amount, type, description, refType, refId) {
    const r = db.run('UPDATE users SET balance_cents = balance_cents - ? WHERE id = ? AND balance_cents >= ?', amount, userId, amount);
    if (!r.changes) fail(400, `Not enough balance. You need ${fmt(amount)} — add funds in your Wallet.`);
    ledger(userId, type, -amount, description, refType, refId);
  }

  const feeOf = (amount) => Math.round((amount * config.feePercent) / 100);

  // Client's balance -> escrow for one milestone.
  function fundMilestone(m, contract) {
    return db.tx(() => {
      const r = db.run("UPDATE milestones SET status = 'funded', updated_at = datetime('now') WHERE id = ? AND status = 'pending'", m.id);
      if (!r.changes) fail(409, 'This milestone is not waiting for funding.');
      debit(contract.client_id, m.amount_cents, 'escrow_fund', `Escrow for "${m.title}"`, 'milestone', m.id);
      notify(contract.freelancer_id, `Milestone "${m.title}" (${fmt(m.amount_cents)}) is funded — you can start work.`, `/contracts/${contract.id}`);
    });
  }

  // Escrow -> freelancer (minus fee). `amount` lets a dispute release only part; the rest goes back to the client.
  function releaseMilestone(m, contract, { freelancerShare = m.amount_cents, reason = 'released' } = {}) {
    return db.tx(() => {
      const r = db.run(
        "UPDATE milestones SET status = ?, updated_at = datetime('now') WHERE id = ? AND status IN ('funded','submitted','disputed')",
        freelancerShare > 0 ? 'released' : 'refunded', m.id,
      );
      if (!r.changes) fail(409, 'This milestone has no money in escrow.');
      const toClient = m.amount_cents - freelancerShare;
      if (freelancerShare > 0) {
        const fee = feeOf(freelancerShare);
        credit(contract.freelancer_id, freelancerShare - fee, 'earning', `Payment for "${m.title}" (${fmt(fee)} service fee taken)`, 'milestone', m.id);
        if (fee > 0) ledger(null, 'platform_fee', fee, `${config.feePercent}% fee on "${m.title}"`, 'milestone', m.id);
        notify(contract.freelancer_id, `You were paid ${fmt(freelancerShare - fee)} for "${m.title}".`, `/contracts/${contract.id}`);
      }
      if (toClient > 0) {
        credit(contract.client_id, toClient, 'refund', `Refund from escrow for "${m.title}"`, 'milestone', m.id);
        notify(contract.client_id, `${fmt(toClient)} from "${m.title}" was refunded to your wallet.`, `/contracts/${contract.id}`);
      }
      if (reason === 'released' && freelancerShare > 0) {
        notify(contract.client_id, `You released ${fmt(freelancerShare)} for "${m.title}".`, `/contracts/${contract.id}`);
      }
    });
  }

  function refundMilestone(m, contract) {
    return releaseMilestone(m, contract, { freelancerShare: 0, reason: 'refunded' });
  }

  function completePayment(payment, note = '') {
    return db.tx(() => {
      const r = db.run(
        "UPDATE payments SET status = 'completed', completed_at = datetime('now'), admin_note = ? WHERE id = ? AND status = 'pending'",
        note, payment.id,
      );
      if (!r.changes) return false; // already handled (e.g. a repeated webhook)
      credit(payment.user_id, payment.amount_cents, 'deposit', `Deposit via ${payment.provider}`, 'payment', payment.id);
      notify(payment.user_id, `${fmt(payment.amount_cents)} was added to your wallet.`, '/wallet');
      return true;
    });
  }

  return { notify, ledger, credit, debit, feeOf, fundMilestone, releaseMilestone, refundMilestone, completePayment };
}
