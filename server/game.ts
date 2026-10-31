import { randomBytes, randomInt } from "node:crypto";
import {
  categories,
  demoQuestions,
  formalQuestions,
  type Question,
} from "./bank.js";
export type Settings = {
  capacity: number;
  rounds: number;
  sipsPerCup: number;
  answerSeconds: number;
  betSeconds: number;
  mode: "demo" | "formal";
};
export type Player = {
  id: string;
  token: string;
  name: string;
  online: boolean;
  offlineAt: number | null;
  paused: boolean;
  sips: number;
  correct: number;
  answered: number;
  bets: number;
  hits: number;
};
export type Stage =
  "lobby" | "category" | "betting" | "answering" | "result" | "finished";
export type Result = {
  skipped: boolean;
  reason?: string;
  correct: boolean;
  selected: string | null;
  question?: Question;
  penalty: number;
  bets: Record<string, boolean>;
  drinks: Record<string, number>;
};
const shuffle = <T>(a: T[]) => {
  const b = [...a];
  for (let i = b.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [b[i], b[j]] = [b[j], b[i]];
  }
  return b;
};
export function cleanName(value: unknown) {
  if (typeof value !== "string" || !value.trim() || value.trim().length > 16)
    throw new Error("昵称需要 1～16 个字符");
  return value.trim();
}
export function settingsOf(raw: Partial<Settings>): Settings {
  const number = (v: unknown, min: number, max: number) => {
    if (!Number.isInteger(v) || Number(v) < min || Number(v) > max)
      throw new Error("房间设置超出范围");
    return Number(v);
  };
  return {
    capacity: number(raw.capacity, 2, 10),
    rounds: number(raw.rounds, 1, 20),
    sipsPerCup: number(raw.sipsPerCup, 1, 30),
    answerSeconds: number(raw.answerSeconds, 0, 120),
    betSeconds: number(raw.betSeconds, 5, 60),
    mode: raw.mode === "formal" ? "formal" : "demo",
  };
}
export function calculate(
  correct: boolean,
  bets: Record<string, boolean>,
  answererId: string,
) {
  const penalty = 1 + Object.keys(bets).length;
  return {
    penalty,
    drinks: {
      [answererId]: correct ? 0 : penalty,
      ...Object.fromEntries(
        Object.entries(bets).map(([id, prediction]) => [
          id,
          prediction === correct ? 0 : penalty,
        ]),
      ),
    },
  };
}
export class Room {
  code: string;
  hostId = "";
  players: Player[] = [];
  settings: Settings;
  stage: Stage = "lobby";
  order: string[] = [];
  turn = 0;
  offered: string[] = [];
  used = new Set<string>();
  question: Question | null = null;
  bets: Record<string, boolean> = {};
  eligible: string[] = [];
  deadline: number | null = null;
  result: Result | null = null;
  finishReason = "";
  touched = Date.now();
  pauseRemaining: number | null = null;
  suspended = false;
  constructor(code: string, settings: Partial<Settings>) {
    this.code = code;
    this.settings = settingsOf(settings);
  }
  get bank() {
    return this.settings.mode === "demo" ? demoQuestions : formalQuestions;
  }
  get actorId() {
    return this.order[this.turn % this.order.length];
  }
  get actor() {
    return this.players.find((p) => p.id === this.actorId);
  }
  get host() {
    return this.players.find((p) => p.id === this.hostId);
  }
  player(id: string) {
    const p = this.players.find((p) => p.id === id);
    if (!p) throw new Error("玩家不在房间内");
    return p;
  }
  requireHost(id: string) {
    if (id !== this.hostId) throw new Error("只有房主可以操作");
  }
  add(name: unknown) {
    if (this.stage !== "lobby")
      throw new Error("本局已开始，新玩家请等待下一局");
    if (this.players.length >= this.settings.capacity)
      throw new Error("房间已满");
    const n = cleanName(name);
    if (this.players.some((p) => p.name === n)) throw new Error("昵称已被使用");
    const p: Player = {
      id: randomBytes(8).toString("hex"),
      token: randomBytes(24).toString("hex"),
      name: n,
      online: true,
      offlineAt: null,
      paused: false,
      sips: 0,
      correct: 0,
      answered: 0,
      bets: 0,
      hits: 0,
    };
    this.players.push(p);
    if (!this.hostId) this.hostId = p.id;
    return p;
  }
  update(id: string, raw: Partial<Settings>) {
    this.requireHost(id);
    if (this.stage !== "lobby") throw new Error("仅可在大厅修改设置");
    const s = settingsOf(raw);
    if (s.capacity < this.players.length)
      throw new Error("人数不能小于已加入人数");
    this.settings = s;
  }
  remove(id: string, target: string) {
    this.requireHost(id);
    if (this.stage !== "lobby" || target === id)
      throw new Error("无法移除此玩家");
    this.player(target);
    this.players = this.players.filter((p) => p.id !== target);
  }
  start(id: string) {
    this.requireHost(id);
    if (this.stage !== "lobby") throw new Error("游戏已开始");
    if (
      this.players.length !== this.settings.capacity ||
      this.players.some((p) => !p.online)
    )
      throw new Error("请等待所有玩家加入并上线");
    if (this.bank.length === 0)
      throw new Error("正式题库暂无题目，请切换演示题库");
    this.order = shuffle(this.players.map((p) => p.id));
    this.turn = 0;
    this.used.clear();
    this.finishReason = "";
    this.players.forEach((p) => {
      p.sips = p.correct = p.answered = p.bets = p.hits = 0;
      p.paused = false;
    });
    this.begin();
  }
  begin() {
    this.question = null;
    this.bets = {};
    this.eligible = [];
    this.result = null;
    this.deadline = null;
    this.suspended = false;
    this.pauseRemaining = null;
    if (this.turn >= this.settings.rounds * this.order.length) {
      this.stage = "finished";
      this.finishReason = "设定轮次已完成";
      return;
    }
    this.offered = shuffle(
      categories
        .filter((c) =>
          this.bank.some((q) => q.categoryId === c.id && !this.used.has(q.id)),
        )
        .map((c) => c.id),
    ).slice(0, 5);
    if (!this.offered.length) {
      this.stage = "finished";
      this.finishReason = "本局可用题目已全部用完";
      return;
    }
    this.stage = "category";
    if (!this.actor?.online) this.suspended = true;
  }
  choose(id: string, category: string) {
    if (id !== this.actorId || this.stage !== "category" || this.suspended)
      throw new Error("当前不能选择板块");
    if (!this.offered.includes(category)) throw new Error("该板块不可用");
    const pool = this.bank.filter(
      (q) => q.categoryId === category && !this.used.has(q.id),
    );
    this.question = pool[randomInt(pool.length)];
    this.used.add(this.question.id);
    this.eligible = this.players
      .filter((p) => p.id !== id && p.online && !p.paused)
      .map((p) => p.id);
    this.stage = "betting";
    this.deadline = Date.now() + this.settings.betSeconds * 1000;
    if (!this.eligible.length) this.lockBets();
  }
  bet(id: string, value: unknown) {
    if (
      this.stage !== "betting" ||
      this.suspended ||
      !this.eligible.includes(id) ||
      typeof value !== "boolean" ||
      id in this.bets
    )
      throw new Error("无法下注或已提交");
    if (this.deadline && Date.now() >= this.deadline) {
      this.lockBets();
      throw new Error("下注时间已结束");
    }
    this.bets[id] = value;
    if (this.eligible.every((p) => p in this.bets)) this.lockBets();
  }
  lockBets() {
    if (this.stage !== "betting") return;
    this.stage = "answering";
    this.deadline = this.settings.answerSeconds
      ? Date.now() + this.settings.answerSeconds * 1000
      : null;
  }
  answer(id: string, option: unknown) {
    if (
      id !== this.actorId ||
      this.stage !== "answering" ||
      this.suspended ||
      typeof option !== "string" ||
      !["A", "B", "C", "D"].includes(option)
    )
      throw new Error("当前无法提交答案");
    if (this.deadline && Date.now() >= this.deadline) {
      this.settle(null);
      return;
    }
    this.settle(option);
  }
  settle(selected: string | null) {
    if (this.stage !== "answering" || !this.question) return;
    const correct = selected === this.question.answer;
    const { penalty, drinks } = calculate(correct, this.bets, this.actorId);
    for (const p of this.players) {
      p.sips += drinks[p.id] ?? 0;
      if (p.id === this.actorId) {
        p.answered++;
        if (correct) p.correct++;
      } else if (p.id in this.bets) {
        p.bets++;
        if (this.bets[p.id] === correct) p.hits++;
      }
    }
    this.result = {
      skipped: false,
      correct,
      selected,
      question: this.question,
      penalty,
      bets: { ...this.bets },
      drinks,
    };
    this.stage = "result";
    this.deadline = null;
    this.suspended = false;
  }
  next(id: string) {
    this.requireHost(id);
    if (this.stage !== "result") throw new Error("请等待本回合结束");
    this.turn++;
    this.begin();
  }
  replay(id: string) {
    this.requireHost(id);
    if (this.stage !== "finished") throw new Error("本局尚未结束");
    this.stage = "lobby";
    this.result = null;
    this.deadline = null;
    this.order = [];
    this.turn = 0;
  }
  skip(id: string) {
    this.requireHost(id);
    if (
      !this.suspended ||
      !this.actor?.offlineAt ||
      Date.now() - this.actor.offlineAt < 30000
    )
      throw new Error("答题者离线满 30 秒后可跳过");
    this.result = {
      skipped: true,
      reason: "答题者离线，本回合跳过，不结算",
      correct: false,
      selected: null,
      penalty: 0,
      bets: {},
      drinks: {},
    };
    this.stage = "result";
    this.suspended = false;
    this.deadline = null;
  }
  connection(id: string, online: boolean) {
    const p = this.player(id);
    p.online = online;
    p.offlineAt = online ? null : Date.now();
    if (
      id !== this.actorId ||
      !["category", "betting", "answering"].includes(this.stage)
    )
      return;
    if (!online && !this.suspended) {
      this.suspended = true;
      this.pauseRemaining = this.deadline
        ? Math.max(0, this.deadline - Date.now())
        : null;
      this.deadline = null;
    } else if (online && this.suspended) {
      this.suspended = false;
      this.deadline =
        this.pauseRemaining !== null ? Date.now() + this.pauseRemaining : null;
      this.pauseRemaining = null;
    }
  }
  tick(now = Date.now()) {
    let changed = false;
    if (
      this.host &&
      !this.host.online &&
      this.host.offlineAt !== null &&
      now - this.host.offlineAt >= 30000
    ) {
      const next = this.players.find((p) => p.online);
      if (next) {
        this.hostId = next.id;
        changed = true;
      }
    }
    if (!this.suspended && this.deadline && now >= this.deadline) {
      if (this.stage === "betting") this.lockBets();
      else if (this.stage === "answering") this.settle(null);
      changed = true;
    }
    return changed;
  }
  view(id: string) {
    const unlocked = ["answering", "result", "finished"].includes(this.stage);
    return {
      code: this.code,
      settings: this.settings,
      stage: this.stage,
      hostId: this.hostId,
      players: this.players.map(({ token, ...p }) => p),
      order: this.order,
      turn: this.turn,
      actorId: this.actorId,
      offered: this.offered,
      categoryId: this.question?.categoryId,
      question:
        unlocked && this.question
          ? {
              id: this.question.id,
              question: this.question.question,
              options: this.question.options,
            }
          : null,
      bets: unlocked ? this.bets : {},
      myBet: this.bets[id] ?? null,
      betCount: Object.keys(this.bets).length,
      eligibleCount: this.eligible.length,
      eligible: this.eligible.includes(id),
      penalty: 1 + Object.keys(this.bets).length,
      deadline: this.deadline,
      suspended: this.suspended,
      result: this.stage === "result" ? this.result : null,
      finishReason: this.finishReason,
      serverNow: Date.now(),
    };
  }
}
export type RoomView = ReturnType<Room["view"]>;
