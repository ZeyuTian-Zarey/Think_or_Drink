import React, { useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import { io } from "socket.io-client";
import type { RoomView, Settings } from "../server/game";
import "./style.css";
const socket = io({ autoConnect: false });
type Identity = { code: string; id: string; token: string };
type Category = {
  id: string;
  name: string;
  icon: string;
  subtitle: string;
  color: string;
};
const defaults: Settings = {
  capacity: 4,
  rounds: 5,
  sipsPerCup: 5,
  answerSeconds: 30,
  betSeconds: 15,
  mode: "demo",
};
const readIdentity = (): Identity | null => {
  try {
    return JSON.parse(localStorage.getItem("tod.identity") ?? "null");
  } catch {
    return null;
  }
};
const cupText = (sips: number, size: number) =>
  sips === 0
    ? "轻松过关"
    : `${Math.floor(sips / size) ? `${Math.floor(sips / size)} 杯` : ""}${sips % size ? `${Math.floor(sips / size) ? " + " : ""}${sips % size} 口` : ""}`;
function Glass({ className = "" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 140 180"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M29 30h82l-10 108c-1 12-61 12-62 0L29 30Z"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="m34 77 7 58c1 7 57 7 58 0l6-58c-21 12-49-13-71 0Z"
        fill="currentColor"
        opacity=".75"
      />
      <ellipse
        cx="70"
        cy="30"
        rx="41"
        ry="9"
        stroke="currentColor"
        strokeWidth="3"
      />
      <path
        d="m58 48 14 6-4 18-15-5 5-19Zm24 38 14 7-7 17-15-6 8-18Z"
        stroke="#141713"
        strokeWidth="2"
      />
      <path
        d="M12 62h9m97 46h12M110 5v12m-6-6h12M18 126v12m-6-6h12"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
      />
    </svg>
  );
}
function SettingsFields({
  value,
  onChange,
  formalCount,
}: {
  value: Settings;
  onChange: (s: Settings) => void;
  formalCount: number;
}) {
  const fields: [keyof Settings, string, number[]][] = [
    ["capacity", "房间人数", [2, 3, 4, 5, 6, 7, 8, 9, 10]],
    ["rounds", "游戏轮数", Array.from({ length: 20 }, (_, i) => i + 1)],
    ["sipsPerCup", "几口一杯", Array.from({ length: 30 }, (_, i) => i + 1)],
    ["answerSeconds", "答题时限", [0, 15, 30, 45, 60, 90, 120]],
    ["betSeconds", "下注时限", [5, 10, 15, 20, 30, 60]],
  ];
  return (
    <>
      <div className="settings-grid">
        {fields.map(([key, label, options]) => (
          <label key={key}>
            {label}
            <select
              value={value[key]}
              onChange={(e) =>
                onChange({ ...value, [key]: Number(e.target.value) })
              }
            >
              {options.map((n) => (
                <option key={n} value={n}>
                  {key === "capacity"
                    ? `${n} 人`
                    : key === "rounds"
                      ? `${n} 轮`
                      : key === "sipsPerCup"
                        ? `${n} 口 = 1 杯`
                        : n === 0
                          ? "不限时"
                          : `${n} 秒`}
                </option>
              ))}
            </select>
          </label>
        ))}
        <label>
          使用题库
          <select
            value={value.mode}
            onChange={(e) =>
              onChange({ ...value, mode: e.target.value as Settings["mode"] })
            }
          >
            <option value="demo">演示题库 · 30 题</option>
            <option value="formal" disabled={!formalCount}>
              正式题库 · {formalCount} 题
            </option>
          </select>
        </label>
      </div>
      <p className="hint">
        每人各答 1 题为一轮。题目用尽会提前结算。杯数仅按口数换算。
      </p>
    </>
  );
}
function App() {
  const [identity, setIdentity] = useState<Identity | null>(readIdentity);
  const [room, setRoom] = useState<RoomView | null>(null);
  const [connected, setConnected] = useState(false);
  const [recovering, setRecovering] = useState(!!readIdentity());
  const [replaced, setReplaced] = useState(false);
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [categories, setCategories] = useState<Category[]>([]);
  const [formalCount, setFormalCount] = useState(0);
  const [mode, setMode] = useState<"create" | "join">(() =>
    new URLSearchParams(location.search).has("room") ? "join" : "create",
  );
  const [name, setName] = useState(
    () => localStorage.getItem("tod.name") ?? "",
  );
  const [code, setCode] = useState(
    () => new URLSearchParams(location.search).get("room") ?? "",
  );
  const [settings, setSettings] = useState<Settings>(defaults);
  const [rules, setRules] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [editing, setEditing] = useState(false);
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!rules) return;
    const previous = document.activeElement as HTMLElement | null;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const modal = document.querySelector<HTMLElement>(".rules-modal");
    const buttons = modal?.querySelectorAll<HTMLButtonElement>("button");
    buttons?.[0]?.focus();
    const handleKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setRules(false);
      if (event.key === "Tab" && buttons?.length) {
        const first = buttons[0],
          last = buttons[buttons.length - 1];
        if (event.shiftKey && document.activeElement === first) {
          event.preventDefault();
          last.focus();
        } else if (!event.shiftKey && document.activeElement === last) {
          event.preventDefault();
          first.focus();
        }
      }
    };
    document.addEventListener("keydown", handleKey);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKey);
      previous?.focus();
    };
  }, [rules]);
  const forget = () => {
    localStorage.removeItem("tod.identity");
    setIdentity(null);
    setRoom(null);
    setRecovering(false);
  };
  useEffect(() => {
    fetch("/api/catalog")
      .then((r) => {
        if (!r.ok) throw new Error();
        return r.json();
      })
      .then((d) => {
        setCategories(d.categories);
        setFormalCount(d.formalCount);
      })
      .catch(() => setError("题库信息加载失败，请刷新重试"));
    const connect = () => {
      setConnected(true);
      const stored = readIdentity();
      if (stored) {
        setRecovering(true);
        socket.emit(
          "action",
          { type: "resume", code: stored.code, token: stored.token },
          (r: any) => {
            setRecovering(false);
            if (!r.ok) {
              forget();
              setError(r.error);
            } else setIdentity(r.identity);
          },
        );
      }
    };
    const state = (s: RoomView) => {
      setRoom(s);
      setOffset(s.serverNow - Date.now());
      setRecovering(false);
    };
    const disconnect = () => setConnected(false);
    const removed = () => {
      forget();
      setError("房主已将你移出房间");
      socket.connect();
    };
    const replacement = () => {
      setReplaced(true);
      forget();
    };
    socket.on("connect", connect);
    socket.on("disconnect", disconnect);
    socket.on("state", state);
    socket.on("removed", removed);
    socket.on("replaced", replacement);
    socket.on("connect_error", disconnect);
    socket.connect();
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => {
      clearInterval(timer);
      socket.off("connect", connect);
      socket.off("disconnect", disconnect);
      socket.off("state", state);
      socket.off("removed", removed);
      socket.off("replaced", replacement);
      socket.off("connect_error", disconnect);
      socket.disconnect();
    };
  }, []);
  useEffect(() => {
    setSelected(null);
  }, [room?.question?.id, room?.stage]);
  useEffect(() => {
    if (!error) return;
    const timer = setTimeout(() => setError(""), 6500);
    return () => clearTimeout(timer);
  }, [error]);
  const action = async (
    type: string,
    payload: Record<string, unknown> = {},
  ) => {
    if (!socket.connected) {
      setError("连接中断，正在尝试重连");
      return false;
    }
    setPending(true);
    return new Promise<boolean>((resolve) =>
      socket
        .timeout(8000)
        .emit("action", { type, ...payload }, (err: any, r: any) => {
          setPending(false);
          if (err || !r?.ok) {
            setError(err ? "操作未确认，重连后将同步最新状态" : r.error);
            resolve(false);
            return;
          }
          if (r.identity) {
            localStorage.setItem("tod.identity", JSON.stringify(r.identity));
            setIdentity(r.identity);
            localStorage.setItem("tod.name", name.trim());
          }
          resolve(true);
        }),
    );
  };
  const copy = async () => {
    try {
      const url = new URL(location.href);
      url.search = "";
      url.searchParams.set("room", room!.code);
      await navigator.clipboard.writeText(url.toString());
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(`请复制房间码：${room?.code}`);
    }
  };
  const me = room?.players.find((p) => p.id === identity?.id);
  const host = room?.hostId === identity?.id;
  const actor = room?.players.find((p) => p.id === room.actorId);
  const isActor = room?.actorId === identity?.id;
  const remaining = room?.deadline
    ? Math.max(0, Math.ceil((room.deadline - (now + offset)) / 1000))
    : null;
  const category = categories.find((c) => c.id === room?.categoryId);
  const round = room
    ? Math.floor(room.turn / Math.max(room.order.length, 1)) + 1
    : 1;
  const leave = async () => {
    if (await action("leave")) forget();
  };
  return (
    <div className="app-shell">
      <header className="site-header">
        <a
          className="brand"
          href="/"
          onClick={(e) => {
            if (room) {
              e.preventDefault();
              setRules(true);
            }
          }}
        >
          <span className="brand-mark">
            t<span>∕</span>d
          </span>
          <span>
            THINK OR DRINK<small>智 饮 俱 乐 部</small>
          </span>
        </a>
        <div className="header-right">
          <span className={`connection ${connected ? "live" : ""}`}>
            <i />
            {connected ? "已连接" : "连接中"}
          </span>
          <button className="text-button" onClick={() => setRules(true)}>
            玩法说明 <span>↗</span>
          </button>
        </div>
      </header>
      {error && (
        <div className="toast" role="alert">
          <span>{error}</span>
          <button aria-label="关闭提示" onClick={() => setError("")}>
            ×
          </button>
        </div>
      )}
      {replaced ? (
        <main className="empty-state">
          <h1>已在另一页面继续</h1>
          <p>同一玩家只保留一个连接。你可以关闭此页面，或重新进入。</p>
          <button
            className="primary"
            onClick={() => {
              setReplaced(false);
              socket.connect();
            }}
          >
            返回首页
          </button>
        </main>
      ) : recovering ? (
        <main className="empty-state">
          <span className="eyebrow">WELCOME BACK</span>
          <h1>正在回到你的座位…</h1>
          <p>同步房间和游戏进度</p>
          <button
            className="secondary"
            onClick={() => {
              forget();
              socket.disconnect();
              socket.connect();
            }}
          >
            放弃恢复，返回首页
          </button>
        </main>
      ) : !room ? (
        <main className="landing">
          <section className="hero">
            <div className="eyebrow">
              <span className="tiny-star">✦</span> A LITTLE KNOWLEDGE. A LITTLE
              COURAGE.
            </div>
            <h1>
              有点知识，
              <br />
              也有点
              <span className="accent-word">
                胆量。
                <svg viewBox="0 0 230 15" aria-hidden="true">
                  <path d="M3 10 Q100 -3 225 7" />
                </svg>
              </span>
            </h1>
            <p className="hero-description">
              选你擅长的，押你相信的。
              <br />
              今晚的聚会，从一道题开始。
            </p>
            <div className="hero-visual">
              <div className="orbit orbit-one" />
              <div className="orbit orbit-two" />
              <span className="orbit-label label-one">
                QUESTION EVERYTHING.
              </span>
              <span className="orbit-label label-two">
                EXCEPT THE GOOD TIMES.
              </span>
              <div className="drink-disc">
                <Glass />
                <span className="disc-star">✳</span>
              </div>
              <span className="visual-note">知识上桌 · 快乐满杯</span>
              <div className="floating-tag">
                <span>✦</span> THINK FIRST.
                <br />
                <b>DRINK LATER.</b>
              </div>
            </div>
            <div className="hero-foot">
              <span>无需注册</span>
              <span>2—10 人同玩</span>
              <span>手机即刻加入</span>
            </div>
          </section>
          <section className="entry-panel">
            <div className="panel-kicker">
              THE NIGHT IS YOUNG <span>01 / LET’S PLAY</span>
            </div>
            <div className="entry-tabs" role="tablist" aria-label="进入方式">
              <button
                role="tab"
                aria-selected={mode === "create"}
                className={mode === "create" ? "active" : ""}
                onClick={() => setMode("create")}
              >
                创建房间 <span>↗</span>
              </button>
              <button
                role="tab"
                aria-selected={mode === "join"}
                className={mode === "join" ? "active" : ""}
                onClick={() => setMode("join")}
              >
                加入房间 <span>↘</span>
              </button>
            </div>
            <h2>
              {mode === "create" ? "好局，由你开场。" : "你的朋友在等你。"}
            </h2>
            <p className="muted">
              {mode === "create"
                ? "定好规则，喊朋友们来坐。"
                : "输入房间码，找到今晚的队友。"}
            </p>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                action(
                  mode,
                  mode === "create" ? { name, settings } : { name, code },
                );
              }}
            >
              <label>
                怎么称呼你？
                <input
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  maxLength={16}
                  required
                  placeholder="给自己取个今晚的名字"
                  autoComplete="nickname"
                />
              </label>
              {mode === "create" ? (
                <>
                  <SettingsFields
                    value={settings}
                    onChange={setSettings}
                    formalCount={formalCount}
                  />
                  <div className="conversion">
                    <span className="mini-glass">▱</span>
                    <div>
                      <strong>{settings.sipsPerCup} 口 = 1 杯</strong>
                      <small>口数、杯数一起记，结算一目了然</small>
                    </div>
                    <span>↗</span>
                  </div>
                </>
              ) : (
                <label>
                  房间码
                  <input
                    className="code-input"
                    value={code}
                    onChange={(e) =>
                      setCode(e.target.value.replace(/\D/g, "").slice(0, 6))
                    }
                    pattern="[0-9]{6}"
                    inputMode="numeric"
                    maxLength={6}
                    required
                    placeholder="输入 6 位房间码"
                    autoComplete="off"
                  />
                </label>
              )}
              <button className="primary wide" disabled={pending || !connected}>
                {pending
                  ? "稍等一下…"
                  : mode === "create"
                    ? "创建我的房间"
                    : "加入朋友的房间"}
                <span>→</span>
              </button>
            </form>
            <div className="entry-note">
              <span>✧</span>
              {mode === "create"
                ? "当前使用演示题库，正式题目待你慢慢添加。"
                : "不拼酒量，先拼一拼你们的默契。"}
            </div>
          </section>
        </main>
      ) : (
        <main className="room-main">
          <div className="room-topline">
            <div>
              <span className="eyebrow">
                {room.stage === "lobby"
                  ? "GATHER YOUR PEOPLE"
                  : room.stage === "finished"
                    ? "THAT WAS A GOOD ROUND"
                    : "LET THE GAME BEGIN"}
              </span>
              <h1>
                {room.stage === "lobby"
                  ? "人齐，好戏开场。"
                  : room.stage === "finished"
                    ? "今晚，谁最懂？"
                    : room.stage === "result"
                      ? "答案揭晓。"
                      : isActor
                        ? "轮到你上场。"
                        : `轮到 ${actor?.name ?? "朋友"} 了。`}
              </h1>
            </div>
            <div className="room-code">
              <small>房间码</small>
              <strong>{room.code}</strong>
              <button className="text-button" onClick={copy}>
                {copied ? "已复制 ✓" : "邀请朋友 ↗"}
              </button>
            </div>
          </div>
          {!connected && (
            <div className="notice" role="status">
              连接中断，正在重连；恢复后会同步最新进度。
            </div>
          )}
          <div className="room-layout">
            <section className="game-panel">
              <div className="panel-kicker">
                <span>
                  {room.settings.mode === "demo"
                    ? "DEMO / 演示题库"
                    : "YOUR QUESTION BANK"}
                </span>
                <span>
                  {room.stage === "lobby"
                    ? `${room.players.length} / ${room.settings.capacity} 人`
                    : `第 ${Math.min(round, room.settings.rounds)} / ${room.settings.rounds} 轮`}
                </span>
              </div>
              {room.stage === "lobby" ? (
                <>
                  <div className="section-heading">
                    <h2>等待朋友入座</h2>
                    <span className="pill">
                      {room.settings.sipsPerCup} 口 / 杯
                    </span>
                  </div>
                  <p className="muted">
                    {host
                      ? "分享房间码，人齐后由你开始。"
                      : "房主正在准备，马上就好。"}
                  </p>
                  <div className="seats">
                    {Array.from({ length: room.settings.capacity }, (_, i) => {
                      const p = room.players[i];
                      return (
                        <div
                          className={`seat ${p ? "occupied" : ""}`}
                          key={p?.id ?? i}
                        >
                          <span className={`avatar avatar-${i % 5}`}>
                            {p ? p.name.slice(0, 1) : "+"}
                          </span>
                          <strong>{p ? p.name : "等待加入"}</strong>
                          {p && (
                            <small>
                              {p.id === room.hostId ? "房主 · " : ""}
                              {p.online ? "已入座" : "离线"}
                            </small>
                          )}
                          {host && p && p.id !== identity?.id && (
                            <button
                              className="remove-player"
                              aria-label={`移除 ${p.name}`}
                              onClick={() => action("remove", { id: p.id })}
                            >
                              ×
                            </button>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  {editing ? (
                    <div className="edit-settings">
                      <SettingsFields
                        value={settings}
                        onChange={setSettings}
                        formalCount={formalCount}
                      />
                      <div className="button-row">
                        <button
                          className="secondary"
                          onClick={() => setEditing(false)}
                        >
                          取消
                        </button>
                        <button
                          className="primary"
                          disabled={pending}
                          onClick={async () => {
                            if (await action("settings", { settings }))
                              setEditing(false);
                          }}
                        >
                          保存设置
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      <div className="room-settings-summary">
                        <span>{room.settings.rounds} 轮</span>
                        <span>
                          {room.settings.answerSeconds
                            ? `${room.settings.answerSeconds} 秒答题`
                            : "答题不限时"}
                        </span>
                        <span>{room.settings.betSeconds} 秒下注</span>
                        <span>{room.settings.sipsPerCup} 口一杯</span>
                      </div>
                      {host && (
                        <button
                          className="text-button"
                          onClick={() => {
                            setSettings(room.settings);
                            setEditing(true);
                          }}
                        >
                          调整房间设置 ↗
                        </button>
                      )}
                    </>
                  )}
                  {host ? (
                    <button
                      className="primary wide start-button"
                      disabled={
                        pending ||
                        !connected ||
                        room.players.length !== room.settings.capacity ||
                        room.players.some((p) => !p.online) ||
                        editing
                      }
                      onClick={() => action("start")}
                    >
                      {room.players.length < room.settings.capacity
                        ? `还差 ${room.settings.capacity - room.players.length} 位朋友`
                        : "人齐了，开始游戏"}
                      <span>→</span>
                    </button>
                  ) : (
                    <div className="waiting-line">✦ 等待房主开始游戏</div>
                  )}
                  <button
                    className="text-button leave-button"
                    disabled={pending}
                    onClick={leave}
                  >
                    退出房间
                  </button>
                </>
              ) : room.stage === "finished" ? (
                <>
                  <div className="finish-hero">
                    <span className="finish-star">✳</span>
                    <h2>知识与快乐，都满杯。</h2>
                    <p className="muted">{room.finishReason}</p>
                  </div>
                  <div className="leaderboard">
                    {[...room.players]
                      .sort((a, b) => b.correct - a.correct || b.hits - a.hits)
                      .map((p, i) => (
                        <div className="leader-row" key={p.id}>
                          <span className="rank">
                            {String(i + 1).padStart(2, "0")}
                          </span>
                          <span className={`avatar avatar-${i % 5}`}>
                            {p.name.slice(0, 1)}
                          </span>
                          <div>
                            <strong>
                              {p.name}
                              {p.id === identity?.id ? "（你）" : ""}
                            </strong>
                            <small>
                              答对 {p.correct}/{p.answered} · 押中 {p.hits}/
                              {p.bets}
                            </small>
                          </div>
                          <div className="leader-sips">
                            <b>
                              {p.sips}
                              <small> 口</small>
                            </b>
                            <span>
                              {cupText(p.sips, room.settings.sipsPerCup)}
                            </span>
                          </div>
                        </div>
                      ))}
                  </div>
                  <p className="hint">
                    记录为游戏累计应喝口数。{room.settings.sipsPerCup} 口折合 1
                    杯。
                  </p>
                  {host ? (
                    <button
                      className="primary wide"
                      disabled={pending}
                      onClick={() => action("replay")}
                    >
                      原班人马，再来一局 <span>↻</span>
                    </button>
                  ) : (
                    <div className="waiting-line">等待房主开始下一局</div>
                  )}
                  <button
                    className="text-button leave-button"
                    disabled={pending}
                    onClick={leave}
                  >
                    离开房间
                  </button>
                </>
              ) : (
                <>
                  <div className="turn-strip">
                    <span className="pill">{actor?.name} 的回合</span>
                    <span>
                      {room.suspended
                        ? "已暂停"
                        : room.stage === "category"
                          ? "选择板块"
                          : room.stage === "betting"
                            ? "秘密下注"
                            : room.stage === "answering"
                              ? "答题时间"
                              : "本回合结算"}
                      {remaining !== null && (
                        <b
                          className={`timer ${remaining <= 5 ? "urgent" : ""}`}
                        >
                          {remaining}s
                        </b>
                      )}
                    </span>
                  </div>
                  {room.suspended ? (
                    <div className="paused-state">
                      <span>☁</span>
                      <h2>等朋友回来</h2>
                      <p className="muted">
                        答题者暂时离线，计时已暂停。重连后继续。
                      </p>
                      {host && (
                        <button
                          className="secondary"
                          disabled={
                            pending ||
                            !actor?.offlineAt ||
                            now + offset - actor.offlineAt < 30000
                          }
                          onClick={() => action("skip")}
                        >
                          离线满 30 秒后可跳过
                        </button>
                      )}
                    </div>
                  ) : room.stage === "category" ? (
                    <>
                      <h2>
                        {isActor ? "你的主场，你来选。" : "他会选哪个主场？"}
                      </h2>
                      <p className="muted">
                        {isActor
                          ? "选择一个板块，给今晚一点知识含量。"
                          : "板块确定后，你可以押他答对，或挑战他答错。"}
                      </p>
                      <div className="category-grid">
                        {room.offered.map((id) => {
                          const c = categories.find((c) => c.id === id);
                          return (
                            c && (
                              <button
                                className="category-card"
                                key={id}
                                style={
                                  {
                                    "--category": c.color,
                                  } as React.CSSProperties
                                }
                                disabled={!isActor || pending || !connected}
                                onClick={() =>
                                  action("category", { categoryId: id })
                                }
                              >
                                <span className="category-icon">{c.icon}</span>
                                <strong>{c.name}</strong>
                                <small>{c.subtitle}</small>
                                <span className="category-arrow">↗</span>
                              </button>
                            )
                          );
                        })}
                      </div>
                    </>
                  ) : room.stage === "betting" ? (
                    <>
                      <div
                        className="betting-category"
                        style={{ color: category?.color }}
                      >
                        <span>{category?.icon}</span>
                        {category?.name}
                      </div>
                      <h2>
                        {isActor
                          ? "朋友们，会相信你吗？"
                          : "信他，还是挑战他？"}
                      </h2>
                      <p className="muted">
                        题目尚未公开。选定后不能修改，大家提交后统一揭晓。
                      </p>
                      {isActor ? (
                        <div className="bet-wait">
                          <Glass />
                          <strong>
                            下注中{" "}
                            <span>
                              {room.betCount} / {room.eligibleCount}
                            </span>
                          </strong>
                          <p>准备好，让知识替你解围。</p>
                        </div>
                      ) : !room.eligible ? (
                        <div className="notice">
                          你本回合未参与下注，可以一起看题。
                        </div>
                      ) : (
                        <div className="bet-options">
                          <button
                            className={`bet-choice trust ${room.myBet === true ? "chosen" : ""}`}
                            disabled={
                              pending || room.myBet !== null || !connected
                            }
                            onClick={() => action("bet", { value: true })}
                          >
                            <span>↗</span>
                            <strong>押答对</strong>
                            <small>这题，我信你。</small>
                            {room.myBet === true && <b>已锁定 ✓</b>}
                          </button>
                          <button
                            className={`bet-choice challenge ${room.myBet === false ? "chosen" : ""}`}
                            disabled={
                              pending || room.myBet !== null || !connected
                            }
                            onClick={() => action("bet", { value: false })}
                          >
                            <span>↘</span>
                            <strong>押答错</strong>
                            <small>这次，挑战你。</small>
                            {room.myBet === false && <b>已锁定 ✓</b>}
                          </button>
                        </div>
                      )}
                      <div className="bet-progress">
                        <span
                          style={{
                            width: `${room.eligibleCount ? (room.betCount / room.eligibleCount) * 100 : 100}%`,
                          }}
                        />
                      </div>
                      <p className="hint center">
                        已有 {room.betCount} / {room.eligibleCount} 人提交 ·
                        超时未选视为未参与
                      </p>
                    </>
                  ) : room.stage === "answering" ? (
                    <>
                      <div className="question-meta">
                        <span className="pill">
                          {category?.icon} {category?.name}
                        </span>
                        <span>
                          本回合罚数 <b>{room.penalty} 口</b>
                        </span>
                      </div>
                      <h2 className="question-title">
                        {room.question?.question}
                      </h2>
                      <div className="answer-options">
                        {Object.entries(room.question?.options ?? {}).map(
                          ([key, value]) => (
                            <button
                              className={`answer-option ${selected === key ? "selected" : ""}`}
                              key={key}
                              disabled={!isActor || pending || !connected}
                              onClick={() => setSelected(key)}
                            >
                              <span>{key}</span>
                              <strong>{value}</strong>
                              {selected === key && <b>✓</b>}
                            </button>
                          ),
                        )}
                      </div>
                      {isActor ? (
                        <button
                          className="primary wide"
                          disabled={!selected || pending || !connected}
                          onClick={() => action("answer", { option: selected })}
                        >
                          确定答案 <span>→</span>
                        </button>
                      ) : (
                        <div className="waiting-line">
                          {actor?.name} 正在思考，先别剧透。
                        </div>
                      )}
                      <div className="revealed-bets">
                        {room.players
                          .filter((p) => p.id in room.bets)
                          .map((p) => (
                            <span key={p.id}>
                              {p.name}
                              <b
                                className={
                                  room.bets[p.id] ? "positive" : "negative"
                                }
                              >
                                {room.bets[p.id] ? "押答对 ↗" : "押答错 ↘"}
                              </b>
                            </span>
                          ))}
                      </div>
                    </>
                  ) : room.stage === "result" && room.result ? (
                    <>
                      <div
                        className={`result-banner ${room.result.skipped ? "skip" : room.result.correct ? "correct" : "incorrect"}`}
                      >
                        <span>
                          {room.result.skipped
                            ? "—"
                            : room.result.correct
                              ? "✓"
                              : "×"}
                        </span>
                        <div>
                          <small>
                            {room.result.skipped
                              ? "ROUND SKIPPED"
                              : room.result.correct
                                ? "WELL PLAYED"
                                : "NICE TRY"}
                          </small>
                          <h2>
                            {room.result.skipped
                              ? "本回合已跳过"
                              : room.result.correct
                                ? "答对了，漂亮！"
                                : "差一点，下题再来。"}
                          </h2>
                        </div>
                      </div>
                      {room.result.skipped ? (
                        <p className="muted">{room.result.reason}</p>
                      ) : (
                        <>
                          <div className="explanation">
                            <strong>
                              正确答案 {room.result.question?.answer} ·{" "}
                              {
                                room.result.question?.options[
                                  room.result.question.answer
                                ]
                              }
                            </strong>
                            <p>{room.result.question?.explanation}</p>
                            <small>
                              {room.result.selected
                                ? `提交答案：${room.result.selected}`
                                : "答题超时，按答错结算"}
                            </small>
                          </div>
                          <div className="settlement-list">
                            {room.players.map((p, i) => {
                              const sips = room.result!.drinks[p.id] ?? 0;
                              const bet = room.result!.bets[p.id];
                              return (
                                <div key={p.id}>
                                  <span className={`avatar avatar-${i % 5}`}>
                                    {p.name.slice(0, 1)}
                                  </span>
                                  <span>
                                    <strong>
                                      {p.name}
                                      {p.id === identity?.id ? "（你）" : ""}
                                    </strong>
                                    <small>
                                      {p.id === room.actorId
                                        ? "答题者"
                                        : bet === undefined
                                          ? "未参与"
                                          : bet
                                            ? "押答对"
                                            : "押答错"}
                                    </small>
                                  </span>
                                  <span
                                    className={`settlement-number ${sips ? "negative" : "positive"}`}
                                  >
                                    <b>{sips ? `${sips} 口` : "0 口"}</b>
                                    <small>
                                      {cupText(sips, room.settings.sipsPerCup)}
                                    </small>
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </>
                      )}
                      {host ? (
                        <button
                          className="primary wide"
                          disabled={pending || !connected}
                          onClick={() => action("next")}
                        >
                          {room.turn + 1 >=
                          room.settings.rounds * room.order.length
                            ? "查看本局成绩"
                            : "下一位，接着来"}
                          <span>→</span>
                        </button>
                      ) : (
                        <div className="waiting-line">等待房主继续下一回合</div>
                      )}
                    </>
                  ) : null}
                </>
              )}
            </section>
            <aside className="room-sidebar">
              <section className="side-card">
                <div className="panel-kicker">
                  THE PEOPLE <span>{room.players.length} 人</span>
                </div>
                <h3>{room.stage === "lobby" ? "今晚的朋友" : "同桌玩家"}</h3>
                <div className="player-list">
                  {(room.order.length
                    ? room.order
                        .map((id) => room.players.find((p) => p.id === id)!)
                        .filter(Boolean)
                    : room.players
                  ).map((p, i) => (
                    <div
                      className={`player-line ${p.id === room.actorId && room.stage !== "finished" ? "current" : ""}`}
                      key={p.id}
                    >
                      <span className={`avatar avatar-${i % 5}`}>
                        {p.name.slice(0, 1)}
                      </span>
                      <div>
                        <strong>
                          {p.name} {p.id === identity?.id && <small>你</small>}
                        </strong>
                        <small>
                          {!p.online
                            ? "离线"
                            : p.paused
                              ? "暂离"
                              : p.id === room.actorId &&
                                  room.stage !== "finished"
                                ? "当前答题者"
                                : p.id === room.hostId
                                  ? "房主"
                                  : "已就位"}
                        </small>
                      </div>
                      <span
                        className={`presence ${p.online ? "online" : ""}`}
                      />
                    </div>
                  ))}
                </div>
                {me && room.stage !== "lobby" && room.stage !== "finished" && (
                  <button
                    className="text-button pause-toggle"
                    disabled={pending}
                    onClick={() => action("pause", { value: !me.paused })}
                  >
                    {me.paused ? "返回，参与后续下注 ↗" : "暂离后续下注 ↗"}
                  </button>
                )}
              </section>
              <section className="side-card rule-card">
                <span className="eyebrow">HOUSE RULES</span>
                <h3>
                  知识救场，
                  <br />
                  判断买单。
                </h3>
                <div className="rule-formula">
                  1 + 下注人数 <span>本回合罚数</span>
                </div>
                <p>
                  答错和押错，喝一样多。
                  <br />
                  答对和押对，轻松过关。
                </p>
                <div className="cup-rate">
                  <Glass />
                  <span>
                    <b>{room.settings.sipsPerCup} 口</b> = 1 杯
                  </span>
                </div>
              </section>
            </aside>
          </div>
        </main>
      )}
      <footer className="site-footer">
        <span>GOOD QUESTIONS. BETTER COMPANY.</span>
        <span>
          THINK / DRINK / REPEAT <i>✦</i>
        </span>
      </footer>
      {rules && (
        <div className="modal-backdrop" onClick={() => setRules(false)}>
          <section
            className="rules-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="rules-title"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="modal-close"
              aria-label="关闭玩法说明"
              onClick={() => setRules(false)}
            >
              ×
            </button>
            <span className="eyebrow">HOW TO PLAY</span>
            <h2 id="rules-title">一题知识，一桌默契。</h2>
            <ol>
              <li>
                <b>轮流选板块</b>
                <p>答题者选一个板块，题目先保密。</p>
              </li>
              <li>
                <b>其他人秘密下注</b>
                <p>押答对或押答错，提交后不可修改。超时未选不参与本回合。</p>
              </li>
              <li>
                <b>亮题，提交答案</b>
                <p>下注锁定后公布题目。只有答题者可以作答，超时按答错处理。</p>
              </li>
              <li>
                <b>统一结算</b>
                <p>
                  罚数 = 1 +
                  实际下注人数。答错、押错都喝这个数；答对、押对不喝。不会递归叠加。
                </p>
              </li>
            </ol>
            <div className="notice">
              每人各答一题为一轮。几口一杯由房主设置，结算同时显示口数和折合杯数。
            </div>
            <button className="primary wide" onClick={() => setRules(false)}>
              知道了，开玩 <span>→</span>
            </button>
          </section>
        </div>
      )}
    </div>
  );
}
createRoot(document.getElementById("root")!).render(<App />);
