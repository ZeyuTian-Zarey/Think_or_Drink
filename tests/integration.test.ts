import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { once } from "node:events";
import { setTimeout as wait } from "node:timers/promises";
import { io, type Socket } from "socket.io-client";
import { demoQuestions } from "../server/bank.js";
import type { RoomView } from "../server/game.js";
const emit = (socket: Socket, input: unknown) =>
  new Promise<any>((resolve, reject) =>
    socket
      .timeout(3000)
      .emit("action", input, (e: any, r: any) => (e ? reject(e) : resolve(r))),
  );
const until = async (check: () => boolean) => {
  for (let i = 0; i < 100; i++) {
    if (check()) return;
    await wait(30);
  }
  throw new Error("状态同步超时");
};
test(
  "真实 WebSocket 多人完整流程：建房、加入、秘密下注、同罚数、重连、结算、再开",
  { timeout: 25000 },
  async () => {
    const port = 32147;
    const child = spawn(
      process.execPath,
      ["--import", "tsx", "server/index.ts"],
      {
        env: { ...process.env, NODE_ENV: "production", PORT: String(port) },
        stdio: ["ignore", "pipe", "pipe"],
      },
    );
    let logs = "";
    child.stdout.on("data", (d) => (logs += d));
    child.stderr.on("data", (d) => (logs += d));
    const clients: Socket[] = [];
    try {
      let healthy = false;
      for (let i = 0; i < 100; i++) {
        try {
          const r = await fetch(`http://127.0.0.1:${port}/api/health`);
          healthy = r.ok;
          if (healthy) break;
        } catch {}
        await wait(50);
      }
      assert.ok(healthy, logs);
      const connect = async () => {
        const s = io(`http://127.0.0.1:${port}`, {
          transports: ["websocket"],
          forceNew: true,
        });
        clients.push(s);
        await new Promise<void>((resolve) =>
          s.once("connect", () => resolve()),
        );
        return s;
      };
      const a = await connect(),
        b = await connect();
      let va: RoomView;
      let vb: RoomView;
      a.on("state", (v) => (va = v));
      b.on("state", (v) => (vb = v));
      const created = await emit(a, {
        type: "create",
        name: "阿青",
        settings: {
          capacity: 2,
          rounds: 1,
          sipsPerCup: 3,
          answerSeconds: 30,
          betSeconds: 15,
          mode: "demo",
        },
      });
      assert.ok(created.ok);
      const joined = await emit(b, {
        type: "join",
        name: "小白",
        code: created.identity.code,
      });
      assert.ok(joined.ok);
      assert.equal((await emit(b, { type: "start" })).ok, false);
      assert.ok((await emit(a, { type: "start" })).ok);
      await until(() => va?.stage === "category" && vb?.stage === "category");
      for (let turn = 0; turn < 2; turn++) {
        const answerer = va!.actorId === created.identity.id ? a : b;
        const voter = answerer === a ? b : a;
        assert.ok(
          (
            await emit(answerer, {
              type: "category",
              categoryId: va!.offered[0],
            })
          ).ok,
        );
        await until(() => va?.stage === "betting" && vb?.stage === "betting");
        assert.equal(va!.question, null);
        assert.deepEqual(vb!.bets, {});
        assert.ok((await emit(voter, { type: "bet", value: turn === 0 })).ok);
        await until(
          () => va?.stage === "answering" && vb?.stage === "answering",
        );
        assert.equal(va!.penalty, 2);
        assert.ok(!("answer" in va!.question!));
        const q = demoQuestions.find((q) => q.id === va!.question!.id)!;
        const option =
          turn === 0
            ? ["A", "B", "C", "D"].find((o) => o !== q.answer)
            : q.answer;
        assert.ok((await emit(answerer, { type: "answer", option })).ok);
        await until(() => va?.stage === "result" && vb?.stage === "result");
        const result = va!.result!;
        assert.equal(result.penalty, 2);
        assert.equal(result.drinks[va!.actorId], turn === 0 ? 2 : 0);
        const voterId = va!.players.find((p) => p.id !== va!.actorId)!.id;
        assert.equal(result.drinks[voterId], 2);
        if (turn === 0) {
          b.disconnect();
          await until(() =>
            va!.players.some((p) => p.id === joined.identity.id && !p.online),
          );
          const re = await connect();
          re.on("state", (v) => (vb = v));
          const resumed = await emit(re, {
            type: "resume",
            ...joined.identity,
          });
          assert.ok(resumed.ok);
          await until(() => vb?.stage === "result");
          assert.equal(vb!.result!.penalty, 2);
          re.disconnect();
          b.connect();
          await new Promise<void>((resolve) =>
            b.once("connect", () => resolve()),
          );
          assert.ok((await emit(b, { type: "resume", ...joined.identity })).ok);
        }
        assert.ok((await emit(a, { type: "next" })).ok);
        await until(() => va?.stage === (turn === 0 ? "category" : "finished"));
      }
      assert.equal(
        va!.players.reduce((n, p) => n + p.answered, 0),
        2,
      );
      assert.equal(va!.settings.sipsPerCup, 3);
      assert.ok((await emit(a, { type: "replay" })).ok);
      await until(() => va?.stage === "lobby");
      assert.ok(
        (
          await emit(a, {
            type: "settings",
            settings: { ...va!.settings, sipsPerCup: 8 },
          })
        ).ok,
      );
      await until(() => vb?.settings.sipsPerCup === 8);
      // 被移除者可以使用原连接重新加入，不必刷新页面。
      assert.ok((await emit(a, { type: "remove", id: joined.identity.id })).ok);
      assert.ok(
        (
          await emit(b, {
            type: "join",
            name: "小白",
            code: created.identity.code,
          })
        ).ok,
      );
    } finally {
      clients.forEach((s) => s.disconnect());
      child.kill("SIGTERM");
      await Promise.race([once(child, "exit"), wait(2000)]);
      if (child.exitCode === null) child.kill("SIGKILL");
    }
  },
);
