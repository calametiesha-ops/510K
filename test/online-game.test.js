import test from 'node:test';
import assert from 'node:assert/strict';
import worker from '../worker/index.js';
import { analyze, canBeat, legalPlays, VALUE } from '../game-engine.js';

async function request(path, body, status = 200) {
  const response = await worker.fetch(new Request('http://localhost/api/rooms' + path,
    body ? { method: 'POST', body: JSON.stringify(body) } : undefined));
  const data = await response.json();
  assert.equal(response.status, status, JSON.stringify(data));
  return data;
}

function assertSorted(hand) {
  const ranks = hand.map(card => VALUE.get(card.rank));
  assert.deepEqual(ranks, ranks.slice().sort((a, b) => a - b));
}

test('bomb tiers and ordinary ranks', () => {
  const pattern = (ranks, suits) => analyze(ranks.map((rank, i) => ({ rank, suit: suits[i] })));
  const mixed = pattern(['5', '10', 'K'], ['S', 'H', 'S']);
  const flush = pattern(['5', '10', 'K'], ['S', 'S', 'S']);
  const four = pattern(['3', '3', '3', '3'], ['S', 'H', 'D', 'C']);
  assert.ok(canBeat(four, flush));
  assert.ok(canBeat(flush, mixed));
  assert.ok(canBeat(mixed, pattern(['2'], ['S'])));
  assert.ok(canBeat(pattern(['2'], ['S']), pattern(['3'], ['S'])));
});

test('four seats finish games and score only captured cards', async () => {
  await request('', { name: '  ' }, 400);
  await request('', { solo: true }, 400);
  const host = await request('', { name: ' Host ' });
  assert.equal(host.room.players[0].name, 'Host');
  const path = '/' + host.room.code;
  const ids = [host.playerId];
  await request(path + '/join', { name: '  ' }, 400);
  const action = (seat, action, cardIds, status) =>
    request(path + '/action', { playerId: ids[seat], action, cardIds }, status);
  await action(0, 'start', [], 400);
  for (let seat = 1; seat < 4; seat += 1) {
    ids.push((await request(path + '/join', { name: String(seat) })).playerId);
  }
  await action(1, 'start', [], 400);
  let observedPass = false;
  let observedForcedResponse = false;
  let observedCapture = false;
  let observedRemainingPoints = false;
  const totals = [0, 0, 0, 0];
  for (let round = 1; round <= 12; round += 1) {
    let { room } = await action(0, round === 1 ? 'start' : 'next');
    assert.equal(room.round, round);
    await action(0, 'next', [], 400);
    let pot = 0;
    const captured = [0, 0, 0, 0];
    for (let turn = 0; room.phase === 'playing'; turn += 1) {
      assert.ok(turn < 200, 'game must finish');
      const seat = room.turnSeat;
      const state = (await request(path + '?playerId=' + ids[seat])).room;
      assertSorted(state.me.hand);
      assert.ok(state.players.every(p => !('hand' in p || 'id' in p || 'handCount' in p)));
      const options = legalPlays(state.me.hand, state.lastPlay?.pattern)
        .filter(play => turn || play.cards.some(card => card.id === '3-♠'));
      assert.equal(state.me.canPass, !options.length);
      if (options.length) {
        await action(seat, 'pass', [], 400);
        observedForcedResponse ||= Boolean(state.lastPlay);
        const cards = options[0].cards;
        if (!turn) await action(seat, 'play', [cards[0].id, cards[0].id], 400);
        pot += cards.reduce((sum, card) => sum + ({ '5': 5, '10': 10, K: 10 }[card.rank] || 0), 0);
        ({ room } = await action(seat, 'play', cards.map(card => card.id)));
        assert.deepEqual(room.players[seat].playedCards, cards);
        for (const p of state.players) if (p.seat !== seat) assert.deepEqual(room.players[p.seat].playedCards, p.playedCards);
        if (room.phase === 'roundEnd') {
          captured[seat] += pot;
          const last = room.players.find(p => p.finishedRank === 4);
          const finalState = (await request(path + '?playerId=' + ids[last.seat])).room;
          const remaining = finalState.me.hand.reduce((sum, card) => sum + ({ '5': 5, '10': 10, K: 10 }[card.rank] || 0), 0);
          observedRemainingPoints ||= remaining > 0;
          captured[last.seat] += remaining;
        }
      } else {
        observedPass = true;
        ({ room } = await action(seat, 'pass'));
        if (room.lastPlay) {
          assert.equal(room.players[seat].passed, true);
          assert.deepEqual(room.players[seat].playedCards, state.players[seat].playedCards);
        } else {
          assert.ok(room.players.every(p => !p.playedCards.length && !p.passed));
          captured[state.lastPlay.seat] += pot;
          pot = 0;
        }
      }
      assert.deepEqual(room.players.map(p => p.captured), captured);
      assert.equal(room.pendingPoints, room.phase === 'roundEnd' ? 0 : pot);
      for (const p of room.players) {
        const live = captured[p.seat] + (p.finishedRank ? [0, -25, -25, -50][p.finishedRank - 1] : 0);
        assert.equal(p.currentScore, live);
        if (room.phase === 'playing') assert.equal(p.totalScore, totals[p.seat]);
      }
      if (room.phase === 'playing') {
        const anchor = room.lastPlay || options.length ? seat : state.lastPlay.seat;
        const candidate = [1, 2, 3, 4].map(offset => (anchor + offset) % 4)
          .find(next => !room.players[next].finishedRank);
        const reset = !room.lastPlay && !options.length;
        const expected = reset && !room.players[anchor].finishedRank ? anchor : candidate;
        assert.equal(room.turnSeat, expected);
      }
    }
    observedCapture ||= captured.some(Boolean);
    assert.deepEqual(room.players.map(p => p.finishedRank).sort(), [1, 2, 3, 4]);
    for (const p of room.players) {
      totals[p.seat] += [0, -25, -25, -50][p.finishedRank - 1] + captured[p.seat];
      assert.equal(p.totalScore, totals[p.seat]);
    }
    assert.equal(room.players.reduce((sum, p) => sum + p.totalScore, 0), 0);
    await action(1, 'next', [], 400);
  }
  assert.ok(observedPass && observedForcedResponse && observedCapture && observedRemainingPoints);
});

test('solo computers take one turn every three seconds', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const created = await request('', { name: 'Solo', solo: true });
  let { room } = created;
  const path = '/' + room.code;
  assert.equal(room.solo, true);
  assert.equal(room.phase, 'playing');
  assert.equal(room.players.length, 4);
  await request(path + '/join', { name: 'Guest' }, 400);
  const action = (action, cardIds, status) =>
    request(path + '/action', { playerId: created.playerId, action, cardIds }, status);
  const read = async () => (await request(path + '?playerId=' + created.playerId)).room;
  for (let turn = 0; room.phase === 'playing'; turn += 1) {
    assert.ok(turn < 200);
    if (room.turnSeat !== 0) {
      t.mock.timers.tick(2999);
      assert.deepEqual(await read(), room);
      t.mock.timers.tick(1);
      const next = await read();
      assert.notEqual(next.turnSeat, room.turnSeat);
      room = next;
      continue;
    }
    assert.equal(room.turnSeat, 0);
    assertSorted(room.me.hand);
    const play = legalPlays(room.me.hand, room.lastPlay?.pattern).find(candidate =>
      room.lastPlay || room.me.hand.length < 13 || room.players.some(p=>p.playedCards.length) || !room.me.hand.some(c=>c.id==='3-♠') || candidate.cards.some(card => card.id === '3-♠'));
    assert.equal(room.me.canPass, !play);
    ({ room } = play ? await action('play', play.cards.map(card => card.id)) : await action('pass'));
  }
  assert.deepEqual(room.players.map(p => p.finishedRank).sort(), [1, 2, 3, 4]);
  for (const p of room.players) {
    assert.equal(p.totalScore, [0, -25, -25, -50][p.finishedRank - 1] + p.captured);
  }
  assert.equal(room.players.reduce((sum, p) => sum + p.totalScore, 0), 0);
  ({ room } = await action('next'));
  assert.equal(room.round, 2);
  assert.equal(room.phase, 'playing');
  assert.ok(room.players.every(p => !p.playedCards.length));
});
