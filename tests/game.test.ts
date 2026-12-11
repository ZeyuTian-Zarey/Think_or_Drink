import { test } from "node:test";
import assert from "node:assert/strict";
import { Room, calculate, settingsOf } from "../server/game.js";
import {
  demoQuestions,
  formalQuestions,
  validateBank,
} from "../server/bank.js";
const settings = {
  capacity: 4,
  rounds: 1,
  sipsPerCup: 5,
  answerSeconds: 30,
  betSeconds: 15,
  mode: "demo" as const,
};
function setup(capacity = 4) {
  const room = new Room("123456", { ...settings, capacity });
  for (let i = 0; i < capacity; i++) room.add(`玩家${i + 1}`);
  room.start(room.hostId);
  return room;
}
function ready(room: Room) {
  room.choose(room.actorId, room.offered[0]);
  for (const id of room.eligible) room.bet(id, true);
}
test("所有预测组合：答错和押错同罚、答对为零，罚数锁定", () => {
  for (let mask = 0; mask < 8; mask++)
    for (const correct of [false, true]) {
      const bets = Object.fromEntries(
        ["b", "c", "d"].map((id, i) => [id, !!(mask & (1 << i))]),
      );
      const result = calculate(correct, bets, "a");
      assert.equal(result.penalty, 4);
      assert.equal(result.drinks.a, correct ? 0 : 4);
      for (const [id, prediction] of Object.entries(bets))
        assert.equal(result.drinks[id], prediction === correct ? 0 : 4);
    }
  assert.deepEqual(calculate(false, {}, "a"), { penalty: 1, drinks: { a: 1 } });
});
test("几口一杯、人数等设置在服务端校验", () => {
  assert.equal(settingsOf({ ...settings, sipsPerCup: 8 }).sipsPerCup, 8);
  for (const value of [0, 31, 2.5, NaN])
    assert.throws(() => settingsOf({ ...settings, sipsPerCup: value }));
  assert.equal(settingsOf({ ...settings, capacity: 1 }).capacity, 1);
  for (const value of [0, 11, 1.5])
    assert.throws(() => settingsOf({ ...settings, capacity: value }));
});
test("单人可开局，跳过下注并完成多轮答题和结算", () => {
  const r = new Room("123456", { ...settings, capacity: 1, rounds: 2 });
  const p = r.add("独自挑战");
  r.start(p.id);
  for (const correct of [false, true]) {
    assert.equal(r.stage, "category");
    r.choose(p.id, r.offered[0]);
    assert.equal(r.stage, "answering");
    assert.equal(r.eligible.length, 0);
    assert.ok(r.deadline! > Date.now());
    const answer = r.question!.answer;
    r.answer(p.id, correct ? answer : answer === "A" ? "B" : "A");
    assert.equal(r.stage, "result");
    assert.equal(r.result!.penalty, 1);
    assert.equal(r.result!.drinks[p.id], correct ? 0 : 1);
    r.next(p.id);
  }
  assert.equal(r.stage, "finished");
  assert.equal(p.answered, 2);
  assert.equal(p.correct, 1);
  assert.equal(p.sips, 1);
  assert.equal(r.used.size, 2);
});
test("必须人齐并上线，由房主开局", () => {
  const r = new Room("123456", { ...settings, capacity: 2 });
  const p = r.add("甲");
  assert.throws(() => r.start(p.id));
  const q = r.add("乙");
  assert.throws(() => r.start(q.id));
  r.connection(q.id, false);
  assert.throws(() => r.start(p.id));
  r.connection(q.id, true);
  r.update(p.id, { ...r.settings, mode: "formal" });
  r.start(p.id);
  assert.equal(r.stage, "category");
});
test("正式题库十个板块各有 50 道不重复的题", () => {
  const expected = [
    "astronomy",
    "biology",
    "chemistry",
    "chinese",
    "computer",
    "english",
    "finance",
    "geography",
    "history",
    "physics",
  ];
  const total = expected.length * 50;
  assert.equal(formalQuestions.length, total);
  assert.deepEqual(
    [...new Set(formalQuestions.map((q) => q.categoryId))].sort(),
    expected,
  );
  assert.equal(new Set(formalQuestions.map((q) => q.question)).size, total);
  for (const id of expected) {
    const questions = formalQuestions.filter((q) => q.categoryId === id);
    assert.equal(questions.length, 50, id);
    for (const q of questions)
      assert.equal(new Set(Object.values(q.options)).size, 4, q.id);
  }
});
test("每回合提供四个不重复的板块，断线重连保留当回合选项", () => {
  const r = new Room("123456", {
    ...settings,
    capacity: 1,
    rounds: 2,
    mode: "formal",
  });
  const p = r.add("玩家");
  r.start(p.id);
  const categoryIds = new Set(formalQuestions.map((q) => q.categoryId));
  for (let turn = 0; turn < 2; turn++) {
    const offered = [...r.view(p.id).offered];
    assert.equal(offered.length, 4);
    assert.equal(new Set(offered).size, 4);
    assert.ok(offered.every((id) => categoryIds.has(id)));
    const unoffered = [...categoryIds].find((id) => !offered.includes(id))!;
    assert.throws(() => r.choose(p.id, unoffered), /板块不可用/);
    r.connection(p.id, false);
    r.connection(p.id, true);
    assert.deepEqual(r.view(p.id).offered, offered);
    r.choose(p.id, offered[0]);
    r.answer(p.id, r.question!.answer);
    r.next(p.id);
  }
  assert.equal(r.stage, "finished");
});
test("四个新板块都能选，某板块耗尽后只提供剩下的板块", () => {
  const r = new Room("123456", {
    ...settings,
    capacity: 1,
    rounds: 5,
    mode: "formal",
  });
  const p = r.add("玩家");
  r.start(p.id);
  const remaining = new Set(["biology", "chemistry", "geography", "physics"]);
  for (const q of r.bank) {
    if (!remaining.has(q.categoryId)) r.used.add(q.id);
  }
  r.begin();
  for (const id of remaining) {
    assert.equal(r.stage, "category");
    assert.deepEqual(new Set(r.offered), remaining);
    r.choose(p.id, id);
    assert.equal(r.question?.categoryId, id);
    r.answer(p.id, r.question!.answer);
    remaining.delete(id);
    for (const q of r.bank) {
      if (q.categoryId === id) r.used.add(q.id);
    }
    r.next(p.id);
  }
  assert.equal(r.stage, "finished");
});
test("下注秘密保存，题目与答案在对应阶段之前不下发", () => {
  const r = setup();
  const first = r.eligible;
  assert.equal(first.length, 0);
  assert.equal(r.view(r.hostId).question, null);
  r.choose(r.actorId, r.offered[0]);
  r.bet(r.eligible[0], false);
  const v = r.view(r.actorId);
  assert.equal(v.question, null);
  assert.deepEqual(v.bets, {});
  assert.equal(v.betCount, 1);
  assert.equal(v.myBet, null);
  assert.ok(!JSON.stringify(v).includes('"token"'));
  for (const id of r.eligible.slice(1)) r.bet(id, true);
  const unlocked = r.view(r.actorId);
  assert.equal(unlocked.stage, "answering");
  assert.ok(unlocked.question);
  assert.ok(!("answer" in unlocked.question));
  assert.ok(!("explanation" in unlocked.question));
  assert.equal(unlocked.bets[r.eligible[0]], false);
});
test("禁止代答、重复下注、重复结算与提前推进", () => {
  const r = setup();
  r.choose(r.actorId, r.offered[0]);
  const voter = r.eligible[0];
  r.bet(voter, true);
  assert.throws(() => r.bet(voter, false));
  assert.throws(() => r.next(r.hostId));
  for (const id of r.eligible.slice(1)) r.bet(id, true);
  assert.throws(() => r.answer(voter, "A"));
  const actor = r.actorId;
  r.answer(actor, r.question!.answer);
  const total = r.players.map((p) => p.sips);
  assert.throws(() => r.answer(actor, "A"));
  assert.deepEqual(
    r.players.map((p) => p.sips),
    total,
  );
});
test("下注超时只统计实际下注者，暂离玩家不参与后续下注", () => {
  const r = setup();
  const voter = r.players.find((p) => p.id !== r.actorId)!;
  voter.paused = true;
  r.choose(r.actorId, r.offered[0]);
  assert.ok(!r.eligible.includes(voter.id));
  const other = r.eligible[0];
  r.bet(other, false);
  r.tick(r.deadline! + 1);
  assert.equal(r.stage, "answering");
  assert.equal(r.view(other).penalty, 2);
  r.answer(r.actorId, r.question!.answer);
  assert.equal(r.player(other).sips, 2);
  assert.equal(voter.sips, 0);
});
test("答题超时计错且只结算一次", () => {
  const r = setup();
  ready(r);
  const actor = r.actorId;
  r.tick(r.deadline! + 1);
  assert.equal(r.result!.selected, null);
  assert.equal(r.result!.correct, false);
  assert.equal(r.player(actor).sips, 4);
  assert.ok(r.players.every((p) => p.sips === 4));
  r.tick(Date.now() + 999999);
  assert.ok(r.players.every((p) => p.sips === 4));
});
test("断线暂停并恢复剩余时间，房主自动转移", () => {
  const r = setup();
  ready(r);
  const actor = r.actorId;
  const original = r.deadline!;
  r.connection(actor, false);
  assert.equal(r.suspended, true);
  assert.equal(r.deadline, null);
  assert.throws(() => r.answer(actor, "A"));
  r.tick(original + 10000);
  assert.equal(r.stage, "answering");
  r.connection(actor, true);
  assert.equal(r.suspended, false);
  assert.ok(r.deadline! > Date.now());
  r.connection(r.hostId, false);
  const old = r.hostId;
  r.tick(Date.now() + 31000);
  assert.notEqual(r.hostId, old);
  assert.ok(r.host!.online);
});
test("离线跳过无惩罚，已抽题不回池", () => {
  const r = setup();
  ready(r);
  const q = r.question!.id;
  r.connection(r.actorId, false);
  assert.throws(() => r.skip(r.hostId));
  r.actor!.offlineAt = Date.now() - 31000;
  const onlineHost = r.players.find((p) => p.online)!;
  r.hostId = onlineHost.id;
  r.skip(r.hostId);
  assert.equal(r.result!.skipped, true);
  assert.ok(r.players.every((p) => p.sips === 0));
  assert.ok(r.used.has(q));
});
test("轮次完整执行、无重复题目、结算后可再玩", () => {
  const r = setup(2);
  for (let i = 0; i < 2; i++) {
    ready(r);
    r.answer(r.actorId, r.question!.answer);
    r.next(r.hostId);
  }
  assert.equal(r.used.size, 2);
  assert.equal(r.stage, "finished");
  assert.equal(
    r.players.reduce((n, p) => n + p.answered, 0),
    2,
  );
  r.replay(r.hostId);
  assert.equal(r.stage, "lobby");
  r.start(r.hostId);
  assert.ok(r.players.every((p) => p.answered === 0));
});
test("题库耗尽正常结束，所有演示题可校验", () => {
  validateBank(demoQuestions);
  const r = setup();
  demoQuestions.forEach((q) => r.used.add(q.id));
  r.begin();
  assert.equal(r.stage, "finished");
  assert.match(r.finishReason, /用完/);
  assert.throws(() => validateBank([demoQuestions[0], demoQuestions[0]]));
});
test("昵称、房间容量与房主权限受到保护", () => {
  const r = new Room("123456", { ...settings, capacity: 2 });
  const p = r.add("甲");
  assert.throws(() => r.add("甲"));
  assert.throws(() => r.add(" ".repeat(3)));
  const q = r.add("乙");
  assert.throws(() => r.add("丙"));
  assert.throws(() => r.update(q.id, settings));
  assert.throws(() => r.remove(q.id, p.id));
  r.remove(p.id, q.id);
  assert.equal(r.players.length, 1);
});
