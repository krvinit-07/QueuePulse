"use client";

import { useCallback, useEffect, useState } from "react";
import { api, wsCenterUrl } from "@/lib/api";
import type {
  AppointmentSlot,
  AppUser,
  Counter,
  CounterStatus,
  QueueSummary,
  QueueToken,
  ServiceCenter,
  UserRole,
} from "@/lib/types";

const TOKEN_STORAGE_KEY = "queuepulse_web_jwt";

export default function HomePage() {
  const [jwt, setJwt] = useState<string | null>(null);
  const [user, setUser] = useState<AppUser | null>(null);
  const [authMode, setAuthMode] = useState<"login" | "register">("login");
  const [authLoading, setAuthLoading] = useState(false);
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<UserRole>("staff");

  const [centers, setCenters] = useState<ServiceCenter[]>([]);
  const [selectedCenterId, setSelectedCenterId] = useState<number | null>(null);
  const [counters, setCounters] = useState<Counter[]>([]);
  const [slots, setSlots] = useState<AppointmentSlot[]>([]);
  const [summary, setSummary] = useState<QueueSummary | null>(null);
  const [myTokens, setMyTokens] = useState<QueueToken[]>([]);
  const [wsConnected, setWsConnected] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busyAction, setBusyAction] = useState(false);

  // Forms for staff & booking
  const [centerName, setCenterName] = useState("");
  const [centerCategory, setCenterCategory] = useState("Clinic");
  const [centerLocation, setCenterLocation] = useState("");
  const [avgMinutes, setAvgMinutes] = useState(5);
  const [counterName, setCounterName] = useState("");
  const [slotDate, setSlotDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [slotStart, setSlotStart] = useState("09:00");
  const [slotEnd, setSlotEnd] = useState("09:15");
  const [bookingNotes, setBookingNotes] = useState("");

  const isStaff = user?.role === "staff" || user?.role === "admin";

  const refreshCenters = useCallback(async () => {
    const list = await api.listCenters();
    setCenters(list);
    setSelectedCenterId((prev) => {
      if (prev && list.some((c) => c.id === prev)) return prev;
      return list[0]?.id ?? null;
    });
  }, []);

  const refreshSelectedCenter = useCallback(
    async (centerId: number, activeToken: string | null) => {
      const [queueData, counterData, slotData] = await Promise.all([
        api.getCenterQueue(centerId),
        api.listCounters(centerId),
        api.listSlots(centerId),
      ]);
      setSummary(queueData);
      setCounters(counterData);
      setSlots(slotData);
      if (activeToken) {
        const mine = await api.getMyTokens(activeToken);
        setMyTokens(mine);
      }
    },
    [],
  );

  // Restore session on initial mount
  useEffect(() => {
    const saved = window.localStorage.getItem(TOKEN_STORAGE_KEY);
    if (!saved) return;
    api
      .getMe(saved)
      .then((me) => {
        setJwt(saved);
        setUser(me);
      })
      .catch(() => {
        window.localStorage.removeItem(TOKEN_STORAGE_KEY);
      });
  }, []);

  useEffect(() => {
    if (!user) return;
    refreshCenters().catch((err: Error) => setError(err.message));
  }, [user, refreshCenters]);

  useEffect(() => {
    if (!user || !selectedCenterId) {
      setSummary(null);
      setCounters([]);
      return;
    }

    refreshSelectedCenter(selectedCenterId, jwt).catch((err: Error) =>
      setError(err.message),
    );

    const ws = new WebSocket(wsCenterUrl(selectedCenterId));
    ws.onopen = () => setWsConnected(true);
    ws.onclose = () => setWsConnected(false);
    ws.onerror = () => setWsConnected(false);
    ws.onmessage = () => {
      refreshSelectedCenter(selectedCenterId, jwt).catch(() => undefined);
    };

    return () => {
      ws.close();
    };
  }, [user, selectedCenterId, jwt, refreshSelectedCenter]);

  async function handleAuthSubmit(e: React.FormEvent) {
    e.preventDefault();
    setAuthLoading(true);
    setError(null);
    try {
      const res =
        authMode === "register"
          ? await api.register({
              full_name: fullName,
              email,
              password,
              role,
            })
          : await api.login({ email, password });
      window.localStorage.setItem(TOKEN_STORAGE_KEY, res.access_token);
      setJwt(res.access_token);
      setUser(res.user);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setAuthLoading(false);
    }
  }

  function handleLogout() {
    window.localStorage.removeItem(TOKEN_STORAGE_KEY);
    setJwt(null);
    setUser(null);
    setSummary(null);
    setCounters([]);
    setMyTokens([]);
  }

  async function runAction(fn: () => Promise<void>) {
    setBusyAction(true);
    setError(null);
    try {
      await fn();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Action failed");
    } finally {
      setBusyAction(false);
    }
  }

  async function handleCreateCenter(e: React.FormEvent) {
    e.preventDefault();
    if (!jwt) return;
    await runAction(async () => {
      const created = await api.createCenter(jwt, {
        name: centerName,
        category: centerCategory,
        location: centerLocation,
        avg_service_minutes: avgMinutes,
      });
      setCenterName("");
      setCenterLocation("");
      await refreshCenters();
      setSelectedCenterId(created.id);
    });
  }

  async function handleCreateCounter(e: React.FormEvent) {
    e.preventDefault();
    if (!jwt || !selectedCenterId) return;
    await runAction(async () => {
      await api.createCounter(jwt, selectedCenterId, { name: counterName });
      setCounterName("");
      await refreshSelectedCenter(selectedCenterId, jwt);
    });
  }

  async function handleBookToken(e: React.FormEvent) {
    e.preventDefault();
    if (!jwt || !selectedCenterId) return;
    await runAction(async () => {
      await api.bookToken(jwt, selectedCenterId, bookingNotes);
      setBookingNotes("");
      await refreshSelectedCenter(selectedCenterId, jwt);
    });
  }

  return (
    <>
      <header className="topbar">
        <div className="brand">
          Queue<span>Pulse</span>
        </div>
        {user && (
          <div className="row">
            <span className="muted">
              {user.full_name} ({user.role})
            </span>
            <button type="button" className="btn btn-secondary" onClick={handleLogout}>
              Sign out
            </button>
          </div>
        )}
      </header>

      <main className="container">
        {error && <div className="error-banner">{error}</div>}

        {!user ? (
          <section className="auth-card">
            <h2>{authMode === "login" ? "Sign In" : "Create Account"}</h2>
            <p className="muted">
              Use a <strong>staff</strong> account to manage counters &amp; call tokens, or a{" "}
              <strong>user</strong> account to book tokens.
            </p>
            <form onSubmit={handleAuthSubmit}>
              {authMode === "register" && (
                <>
                  <div className="field">
                    <label htmlFor="full-name">Full name</label>
                    <input
                      id="full-name"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Vinit Kumar"
                    />
                  </div>
                  <div className="field">
                    <label htmlFor="role">Role</label>
                    <select
                      id="role"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                      <option value="staff">Staff (Administer queues)</option>
                      <option value="user">Visitor (Book tokens)</option>
                    </select>
                  </div>
                </>
              )}
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                />
              </div>
              <div className="field">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="row">
                <button type="submit" className="btn" disabled={authLoading}>
                  {authLoading
                    ? "Please wait..."
                    : authMode === "login"
                      ? "Sign In"
                      : "Register"}
                </button>
                <button
                  type="button"
                  className="btn btn-secondary"
                  onClick={() =>
                    setAuthMode((m) => (m === "login" ? "register" : "login"))
                  }
                >
                  {authMode === "login" ? "Need an account?" : "Back to Sign In"}
                </button>
              </div>
            </form>
          </section>
        ) : (
          <div className="grid-layout">
            <aside>
              <div className="card">
                <h2>Service Centers</h2>
                {centers.length === 0 ? (
                  <p className="muted">No active centers yet.</p>
                ) : (
                  centers.map((center) => (
                    <button
                      key={center.id}
                      type="button"
                      className={`center-item ${
                        center.id === selectedCenterId ? "active" : ""
                      }`}
                      onClick={() => setSelectedCenterId(center.id)}
                    >
                      <div>
                        <strong>{center.name}</strong>
                      </div>
                      <div className="muted">
                        {center.category} · {center.location}
                      </div>
                    </button>
                  ))
                )}
              </div>

              {isStaff && (
                <div className="card">
                  <h3>New Service Center</h3>
                  <form onSubmit={handleCreateCenter}>
                    <div className="field">
                      <label htmlFor="c-name">Center name</label>
                      <input
                        id="c-name"
                        required
                        value={centerName}
                        onChange={(e) => setCenterName(e.target.value)}
                        placeholder="Campus Health Clinic"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="c-cat">Category</label>
                      <input
                        id="c-cat"
                        required
                        value={centerCategory}
                        onChange={(e) => setCenterCategory(e.target.value)}
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="c-loc">Location</label>
                      <input
                        id="c-loc"
                        required
                        value={centerLocation}
                        onChange={(e) => setCenterLocation(e.target.value)}
                        placeholder="Block A, Ground Floor"
                      />
                    </div>
                    <div className="field">
                      <label htmlFor="c-mins">Avg minutes / visit</label>
                      <input
                        id="c-mins"
                        type="number"
                        min={1}
                        max={180}
                        value={avgMinutes}
                        onChange={(e) => setAvgMinutes(Number(e.target.value))}
                      />
                    </div>
                    <button type="submit" className="btn" disabled={busyAction}>
                      Create Center
                    </button>
                  </form>
                </div>
              )}
            </aside>

            <section>
              {!summary ? (
                <div className="card">
                  <p className="muted">Select or create a service center to manage its live queue.</p>
                </div>
              ) : (
                <>
                  <div className="card">
                    <div className="row" style={{ justifyContent: "space-between", marginBottom: 14 }}>
                      <div>
                        <h2 style={{ marginBottom: 4 }}>{summary.service_center.name}</h2>
                        <span className="muted">
                          {summary.service_center.category} · {summary.service_center.location}
                        </span>
                      </div>
                      <span className={`badge ${wsConnected ? "live" : ""}`}>
                        {wsConnected ? "WS LIVE" : "OFFLINE"}
                      </span>
                    </div>

                    <div className="stats-row">
                      <div className="stat-box">
                        <div className="muted">Waiting</div>
                        <div className="num">{summary.waiting_count}</div>
                      </div>
                      <div className="stat-box">
                        <div className="muted">Serving</div>
                        <div className="num">{summary.serving_tokens.length}</div>
                      </div>
                      <div className="stat-box">
                        <div className="muted">Open Counters</div>
                        <div className="num">{summary.open_counters}</div>
                      </div>
                    </div>

                    <form onSubmit={handleBookToken} className="row">
                      <input
                        style={{
                          flex: 1,
                          minWidth: 200,
                          background: "var(--bg)",
                          color: "var(--text)",
                          border: "1px solid var(--border)",
                          borderRadius: 6,
                          padding: "9px 12px",
                        }}
                        placeholder="Optional visit note..."
                        value={bookingNotes}
                        onChange={(e) => setBookingNotes(e.target.value)}
                      />
                      <button type="submit" className="btn" disabled={busyAction}>
                        Book Token
                      </button>
                    </form>
                  </div>

                  <div className="card">
                    <h3>Counters</h3>
                    {counters.length === 0 ? (
                      <p className="muted">No counters configured yet.</p>
                    ) : (
                      counters.map((counter) => (
                        <div key={counter.id} className="list-row">
                          <div>
                            <strong>{counter.name}</strong>{" "}
                            <span className="badge">{counter.status.toUpperCase()}</span>
                          </div>
                          {isStaff && jwt && (
                            <div className="row">
                              <button
                                type="button"
                                className="btn"
                                disabled={busyAction || counter.status !== "open"}
                                onClick={() =>
                                  runAction(async () => {
                                    await api.callNextToken(jwt, counter.id);
                                    await refreshSelectedCenter(summary.service_center.id, jwt);
                                  })
                                }
                              >
                                Call Next
                              </button>
                              <select
                                aria-label={`Status for ${counter.name}`}
                                value={counter.status}
                                onChange={(e) =>
                                  runAction(async () => {
                                    await api.updateCounterStatus(
                                      jwt,
                                      counter.id,
                                      e.target.value as CounterStatus,
                                    );
                                    await refreshSelectedCenter(summary.service_center.id, jwt);
                                  })
                                }
                                style={{
                                  background: "var(--bg)",
                                  color: "var(--text)",
                                  border: "1px solid var(--border)",
                                  borderRadius: 6,
                                  padding: "7px 10px",
                                }}
                              >
                                <option value="open">Open</option>
                                <option value="paused">Paused</option>
                                <option value="closed">Closed</option>
                              </select>
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    {isStaff && (
                      <form onSubmit={handleCreateCounter} className="row" style={{ marginTop: 12 }}>
                        <input
                          required
                          placeholder="New counter name (e.g. Desk 1)"
                          value={counterName}
                          onChange={(e) => setCounterName(e.target.value)}
                          style={{
                            flex: 1,
                            background: "var(--bg)",
                            color: "var(--text)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "8px 12px",
                          }}
                        />
                        <button type="submit" className="btn btn-secondary" disabled={busyAction}>
                          Add Counter
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="card">
                    <h3>Now Serving</h3>
                    {summary.serving_tokens.length === 0 ? (
                      <p className="muted">No tokens currently being served.</p>
                    ) : (
                      summary.serving_tokens.map((t) => (
                        <div key={t.id} className="list-row">
                          <div>
                            <strong>Token #{t.token_number}</strong> · Counter{" "}
                            {counters.find((c) => c.id === t.counter_id)?.name ??
                              t.counter_id ??
                              "-"}
                            {t.notes ? <div className="muted">{t.notes}</div> : null}
                          </div>
                          {isStaff && jwt && (
                            <div className="row">
                              <button
                                type="button"
                                className="btn"
                                disabled={busyAction}
                                onClick={() =>
                                  runAction(async () => {
                                    await api.updateTokenStatus(jwt, t.id, "completed");
                                    await refreshSelectedCenter(summary.service_center.id, jwt);
                                  })
                                }
                              >
                                Complete
                              </button>
                              <button
                                type="button"
                                className="btn btn-danger"
                                disabled={busyAction}
                                onClick={() =>
                                  runAction(async () => {
                                    await api.updateTokenStatus(jwt, t.id, "no_show");
                                    await refreshSelectedCenter(summary.service_center.id, jwt);
                                  })
                                }
                              >
                                No Show
                              </button>
                            </div>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="card">
                    <h3>Waiting Queue</h3>
                    {summary.waiting_tokens.length === 0 ? (
                      <p className="muted">Queue is empty.</p>
                    ) : (
                      summary.waiting_tokens.map((t) => (
                        <div key={t.id} className="list-row">
                          <div>
                            <strong>Token #{t.token_number}</strong>{" "}
                            <span className="muted">
                              · {t.position_ahead ?? 0} ahead · ~{t.estimated_wait_minutes ?? 0} min
                            </span>
                            {t.notes ? <div className="muted">{t.notes}</div> : null}
                          </div>
                          {jwt && (isStaff || t.user_id === user.id) && (
                            <button
                              type="button"
                              className="btn btn-danger"
                              disabled={busyAction}
                              onClick={() =>
                                runAction(async () => {
                                  await api.cancelToken(jwt, t.id);
                                  await refreshSelectedCenter(summary.service_center.id, jwt);
                                })
                              }
                            >
                              Cancel
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>

                  <div className="card">
                    <h3>Appointment Slots</h3>
                    {slots.length === 0 ? (
                      <p className="muted">No scheduled appointment slots yet.</p>
                    ) : (
                      slots.map((slot) => (
                        <div key={slot.id} className="list-row">
                          <div>
                            <strong>
                              {slot.slot_date} · {slot.start_time}–{slot.end_time}
                            </strong>{" "}
                            <span className="badge">{slot.status.toUpperCase()}</span>
                          </div>
                          {jwt && (
                            <div className="row">
                              {slot.status === "available" && (
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={busyAction}
                                  onClick={() =>
                                    runAction(async () => {
                                      await api.bookSlot(jwt, slot.id);
                                      await refreshSelectedCenter(summary.service_center.id, jwt);
                                    })
                                  }
                                >
                                  Book Slot
                                </button>
                              )}
                              {isStaff && slot.status === "booked" && (
                                <button
                                  type="button"
                                  className="btn"
                                  disabled={busyAction}
                                  onClick={() =>
                                    runAction(async () => {
                                      await api.checkInSlot(jwt, slot.id);
                                      await refreshSelectedCenter(summary.service_center.id, jwt);
                                    })
                                  }
                                >
                                  Check In
                                </button>
                              )}
                            </div>
                          )}
                        </div>
                      ))
                    )}

                    {isStaff && jwt && (
                      <form
                        onSubmit={(e) => {
                          e.preventDefault();
                          runAction(async () => {
                            await api.createSlot(jwt, summary.service_center.id, {
                              slot_date: slotDate,
                              start_time: slotStart,
                              end_time: slotEnd,
                            });
                            await refreshSelectedCenter(summary.service_center.id, jwt);
                          });
                        }}
                        className="row"
                        style={{ marginTop: 12 }}
                      >
                        <input
                          type="date"
                          required
                          value={slotDate}
                          onChange={(e) => setSlotDate(e.target.value)}
                          style={{
                            background: "var(--bg)",
                            color: "var(--text)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "8px 10px",
                          }}
                        />
                        <input
                          type="time"
                          required
                          value={slotStart}
                          onChange={(e) => setSlotStart(e.target.value)}
                          style={{
                            background: "var(--bg)",
                            color: "var(--text)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "8px 10px",
                          }}
                        />
                        <input
                          type="time"
                          required
                          value={slotEnd}
                          onChange={(e) => setSlotEnd(e.target.value)}
                          style={{
                            background: "var(--bg)",
                            color: "var(--text)",
                            border: "1px solid var(--border)",
                            borderRadius: 6,
                            padding: "8px 10px",
                          }}
                        />
                        <button type="submit" className="btn btn-secondary" disabled={busyAction}>
                          Add Slot
                        </button>
                      </form>
                    )}
                  </div>

                  <div className="card">
                    <h3>My Recent Tokens</h3>
                    {myTokens.length === 0 ? (
                      <p className="muted">You haven&apos;t booked any tokens yet.</p>
                    ) : (
                      myTokens.slice(0, 6).map((t) => (
                        <div key={t.id} className="list-row">
                          <div>
                            <strong>Token #{t.token_number}</strong>{" "}
                            <span className="badge">{t.status.toUpperCase()}</span>
                          </div>
                          <span className="muted">
                            {t.status === "waiting"
                              ? `${t.position_ahead ?? 0} ahead · ~${t.estimated_wait_minutes ?? 0}m`
                              : t.queue_date}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </>
              )}
            </section>
          </div>
        )}
      </main>
    </>
  );
}
