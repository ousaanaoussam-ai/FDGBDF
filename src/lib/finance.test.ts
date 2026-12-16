import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildValidatedSplits,
  computeLedger,
  computePairwiseHistory,
  computeStatistics,
  dhToCentimes,
  formatDh,
  splitEquallyCentimes,
  validateRepaymentAmount,
} from './finance.ts';
import type { Transaction } from '../types/finance.ts';

function makeTx(
  partial: Partial<Transaction> &
    Pick<Transaction, 'id' | 'type' | 'amountCentimes' | 'payerId' | 'splits'>
): Transaction {
  return {
    clientTxId: `client-${partial.id}`,
    category: 'food',
    description: 'Test tx',
    occurredAt: '2026-12-10T12:00:00.000Z',
    createdBy: partial.payerId,
    createdAt: '2026-12-10T12:00:00.000Z',
    ...partial,
  };
}

test('zero state produces 0 DH across all friends and no settlements', () => {
  const ledger = computeLedger([]);
  assert.equal(ledger.directSettlements.length, 0);
  assert.equal(ledger.simplifiedSettlements.length, 0);
  for (const id of ['oussama', 'houssam', 'hamza'] as const) {
    assert.equal(ledger.summaries[id].totalPaidCentimes, 0);
    assert.equal(ledger.summaries[id].totalPersonalExpenseCentimes, 0);
    assert.equal(ledger.summaries[id].owedToOthersCentimes, 0);
    assert.equal(ledger.summaries[id].owedByOthersCentimes, 0);
    assert.equal(ledger.summaries[id].netBalanceCentimes, 0);
  }
});

test('Example 1: Hamza pays 90 DH for everyone -> Houssam & Oussama each owe Hamza 30 DH', () => {
  const splits = splitEquallyCentimes(9000, ['oussama', 'houssam', 'hamza'], 'hamza');
  const tx = makeTx({
    id: '1',
    type: 'shared',
    amountCentimes: 9000,
    payerId: 'hamza',
    splits,
  });
  const ledger = computeLedger([tx]);

  assert.equal(ledger.summaries.hamza.totalPaidCentimes, 9000);
  assert.equal(ledger.summaries.hamza.totalPersonalExpenseCentimes, 3000);
  assert.equal(ledger.summaries.hamza.owedByOthersCentimes, 6000);
  assert.equal(ledger.summaries.houssam.owedToOthersCentimes, 3000);
  assert.equal(ledger.summaries.oussama.owedToOthersCentimes, 3000);
  assert.equal(ledger.directSettlements.length, 2);
});

test('Example 2: Hamza pays 60 DH for himself and Houssam -> Houssam owes 30 DH, Oussama unaffected', () => {
  const splits = splitEquallyCentimes(6000, ['hamza', 'houssam'], 'hamza');
  const tx = makeTx({
    id: '2',
    type: 'shared',
    amountCentimes: 6000,
    payerId: 'hamza',
    splits,
  });
  const ledger = computeLedger([tx]);

  assert.equal(ledger.summaries.oussama.totalPaidCentimes, 0);
  assert.equal(ledger.summaries.oussama.netBalanceCentimes, 0);
  assert.equal(ledger.summaries.houssam.owedToOthersCentimes, 3000);
  assert.equal(ledger.summaries.hamza.owedByOthersCentimes, 3000);
});

test('Example 3: Hamza pays 40 DH only for Houssam -> Houssam owes Hamza 40 DH', () => {
  const { splits, error } = buildValidatedSplits({
    type: 'paid_for',
    amountCentimes: 4000,
    payerId: 'hamza',
    beneficiaryId: 'houssam',
  });
  assert.equal(error, undefined);

  const tx = makeTx({
    id: '3',
    type: 'paid_for',
    amountCentimes: 4000,
    payerId: 'hamza',
    splits,
  });
  const ledger = computeLedger([tx]);

  assert.equal(ledger.summaries.houssam.owedToOthersCentimes, 4000);
  assert.equal(ledger.summaries.hamza.owedByOthersCentimes, 4000);
  assert.equal(ledger.summaries.oussama.netBalanceCentimes, 0);
});

test('Example 4: Mutual offset (Houssam owes Hamza 100 DH, Hamza owes Houssam 30 DH -> Houssam owes 70 DH)', () => {
  const tx1 = makeTx({
    id: '4a',
    type: 'paid_for',
    amountCentimes: 10000,
    payerId: 'hamza',
    splits: [{ participantId: 'houssam', shareCentimes: 10000 }],
  });
  const tx2 = makeTx({
    id: '4b',
    type: 'paid_for',
    amountCentimes: 3000,
    payerId: 'houssam',
    splits: [{ participantId: 'hamza', shareCentimes: 3000 }],
  });

  const ledger = computeLedger([tx1, tx2]);
  assert.equal(ledger.directSettlements.length, 1);
  assert.deepEqual(ledger.directSettlements[0], {
    from: 'houssam',
    to: 'hamza',
    amountCentimes: 7000,
  });
});

test('Example 5: Partial repayment (Houssam owes Hamza 100 DH, returns 40 DH -> Remaining 60 DH) and overpayment guard', () => {
  const loanTx = makeTx({
    id: '5a',
    type: 'loan',
    category: 'loan',
    amountCentimes: 10000,
    payerId: 'hamza',
    splits: [{ participantId: 'houssam', shareCentimes: 10000 }],
  });

  // Overpayment check before repaying 120 DH
  const overCheck = validateRepaymentAmount([loanTx], 'houssam', 'hamza', 12000);
  assert.equal(overCheck.valid, false);
  assert.equal(overCheck.maxAllowedCentimes, 10000);

  // Valid partial repayment of 40 DH
  const validCheck = validateRepaymentAmount([loanTx], 'houssam', 'hamza', 4000);
  assert.equal(validCheck.valid, true);

  const partialRepay = makeTx({
    id: '5b',
    type: 'repayment',
    category: 'loan',
    amountCentimes: 4000,
    payerId: 'houssam',
    splits: [{ participantId: 'hamza', shareCentimes: 4000 }],
  });

  const ledger = computeLedger([loanTx, partialRepay]);
  assert.equal(ledger.directSettlements[0].from, 'houssam');
  assert.equal(ledger.directSettlements[0].to, 'hamza');
  assert.equal(ledger.directSettlements[0].amountCentimes, 6000);

  const stats = computeStatistics([loanTx, partialRepay]);
  assert.equal(stats.totalExpenseCentimes, 0);
});

test('Simplified settlement mode reduces circular 3-person debts cleanly', () => {
  const txs = [
    makeTx({
      id: '6a',
      type: 'loan',
      amountCentimes: 3000,
      payerId: 'houssam',
      splits: [{ participantId: 'oussama', shareCentimes: 3000 }],
    }),
    makeTx({
      id: '6b',
      type: 'loan',
      amountCentimes: 3000,
      payerId: 'hamza',
      splits: [{ participantId: 'houssam', shareCentimes: 3000 }],
    }),
    makeTx({
      id: '6c',
      type: 'loan',
      amountCentimes: 1000,
      payerId: 'oussama',
      splits: [{ participantId: 'hamza', shareCentimes: 1000 }],
    }),
  ];

  const ledger = computeLedger(txs);
  assert.equal(ledger.directSettlements.length, 3);
  assert.equal(ledger.simplifiedSettlements.length, 1);
  assert.deepEqual(ledger.simplifiedSettlements[0], {
    from: 'oussama',
    to: 'hamza',
    amountCentimes: 2000,
  });
});

test('Integer centimes avoid floating-point drift on uneven splits (100 DH / 3)', () => {
  const centimes = dhToCentimes('100.00');
  assert.equal(centimes, 10000);
  const splits = splitEquallyCentimes(centimes, ['oussama', 'houssam', 'hamza'], 'oussama');
  const sum = splits.reduce((acc, s) => acc + s.shareCentimes, 0);
  assert.equal(sum, 10000);
  assert.equal(formatDh(3334), '33.34 DH');
  assert.equal(formatDh(3000), '30 DH');
});

test('Custom shares validation rejects mismatched totals and accepts exact centime matches', () => {
  const invalid = buildValidatedSplits({
    type: 'shared',
    amountCentimes: 5000,
    payerId: 'oussama',
    participantIds: ['oussama', 'houssam'],
    customShares: { oussama: 2000, houssam: 2500 },
  });
  assert.ok(invalid.error);

  const valid = buildValidatedSplits({
    type: 'shared',
    amountCentimes: 5000,
    payerId: 'oussama',
    participantIds: ['oussama', 'houssam'],
    customShares: { oussama: 2000, houssam: 3000 },
  });
  assert.equal(valid.error, undefined);
  assert.equal(valid.splits.length, 2);
});

test('Pairwise history returns signed impacts accurately', () => {
  const tx1 = makeTx({
    id: '7a',
    type: 'paid_for',
    amountCentimes: 5000,
    payerId: 'hamza',
    splits: [{ participantId: 'houssam', shareCentimes: 5000 }],
  });
  const historyForHamza = computePairwiseHistory([tx1], 'hamza', 'houssam');
  assert.equal(historyForHamza.length, 1);
  assert.equal(historyForHamza[0].signedImpactCentimes, 5000);

  const historyForOussama = computePairwiseHistory([tx1], 'oussama', 'hamza');
  assert.equal(historyForOussama.length, 0);
});
