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

  // Toggles for cleaner workspace
  const [showNewCenter, setShowNewCenter] = useState(false);
  const [showAddSlot, setShowAddSlot] = useState(false);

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
      setShowNewCenter(false);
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

  if (!user) {
    return (
      <div className="qp-auth-shell">
        <div className="qp-auth-hero">
          <div>
            <div className="qp-hero-badge">
              <span className="qp-dot" /> Real-Time Queue Orchestration
            </div>
            <h1 style={{ fontSize: "2.25rem", margin: "22px 0 12px", lineHeight: 1.15 }}>
              QueuePulse
            </h1>
            <p style={{ color: "#ccfbf1", fontSize: "1.02rem", maxWidth: 420 }}>
              Coordinate service counters, atomic appointment slots, and live visitor wait times
              from a single daylight clinic console.
            </p>
          </div>

          <div className="qp-hero-preview">
            <div style={{ fontSize: "0.78rem", color: "#99f6e4", fontWeight: 700 }}>
              LIVE LOBBY DISPLAY PREVIEW
            </div>
            <div className="qp-hero-ticket">
              <div>
                <div className="mono" style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                  TOKEN #14
                </div>
                <div style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>Consultation Desk 1</div>
              </div>
              <span className="qp-pill live">SERVING NOW</span>
            </div>
            <div className="qp-hero-ticket">
              <div>
                <div className="mono" style={{ fontWeight: 700, fontSize: "1.05rem" }}>
                  TOKEN #15
                </div>
                <div style={{ fontSize: "0.8rem", color: "#cbd5e1" }}>Est. wait ~4 min</div>
              </div>
              <span className="qp-pill warn">NEXT IN LINE</span>
            </div>
          </div>
        </div>

        <div className="qp-auth-panel">
          <section className="qp-auth-box">
            <h2 style={{ margin: "0 0 6px" }}>
              {authMode === "login" ? "Operator & Visitor Sign In" : "Create QueuePulse Account"}
            </h2>
            <p className="qp-muted" style={{ marginTop: 0, marginBottom: 20 }}>
              Sign in as <strong>staff</strong> to run counters, or <strong>visitor</strong> to
              book tokens.
            </p>
            {error && <div className="qp-error">{error}</div>}
            <form onSubmit={handleAuthSubmit}>
              {authMode === "register" && (
                <>
                  <div className="qp-field">
                    <label htmlFor="full-name">Full name</label>
                    <input
                      id="full-name"
                      className="qp-input"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder="Dr. Sharma"
                    />
                  </div>
                  <div className="qp-field">
                    <label htmlFor="role">Account role</label>
                    <select
                      id="role"
                      className="qp-input"
                      value={role}
                      onChange={(e) => setRole(e.target.value as UserRole)}
                    >
                      <option value="staff">Staff (Manage counters &amp; slots)</option>
                      <option value="user">Visitor (Book tokens)</option>
                    </select>
                  </div>
                </>
              )}
              <div className="qp-field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  className="qp-input"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="staff@clinic.in"
                />
              </div>
              <div className="qp-field">
                <label htmlFor="password">Password</label>
                <input
                  id="password"
                  className="qp-input"
                  type="password"
                  required
                  minLength={6}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                />
              </div>
              <div className="qp-flex" style={{ marginTop: 8 }}>
                <button type="submit" className="qp-btn" disabled={authLoading}>
                  {authLoading ? "Connecting..." : authMode === "login" ? "Sign In" : "Create Account"}
                </button>
                <button
                  type="button"
                  className="qp-btn qp-btn-ghost"
                  onClick={() => setAuthMode((m) => (m === "login" ? "register" : "login"))}
                >
                  {authMode === "login" ? "Register account" : "Back to Sign In"}
                </button>
              </div>
            </form>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="qp-shell">
      <aside className="qp-rail">
        <div>
          <div className="qp-logo">
            <div className="qp-logo-mark">Q</div>
            <div>
              <div className="qp-logo-title">QueuePulse</div>
              <div className="qp-logo-sub">Operations Console</div>
            </div>
          </div>

          <div className="qp-rail-section">
            <div className="qp-rail-label">
              <span>Service Centers</span>
              {isStaff && (
                <button
                  type="button"
                  onClick={() => setShowNewCenter((v) => !v)}
                  style={{
                    background: "rgba(255,255,255,0.12)",
                    color: "#fff",
                    border: "none",
                    borderRadius: 6,
                    padding: "2px 8px",
                    fontSize: "0.75rem",
                    cursor: "pointer",
                  }}
                >
                  {showNewCenter ? "Close" : "+ New"}
                </button>
              )}
            </div>

            {centers.length === 0 ? (
              <p style={{ fontSize: "0.84rem", color: "#9bb8bb", padding: "0 8px" }}>
                No active service centers yet.
              </p>
            ) : (
              centers.map((center) => (
                <button
                  key={center.id}
                  type="button"
                  className={`qp-center-btn ${center.id === selectedCenterId ? "active" : ""}`}
                  onClick={() => setSelectedCenterId(center.id)}
                >
                  <div style={{ fontWeight: 600, fontSize: "0.92rem" }}>{center.name}</div>
                  <div className="qp-center-meta">
                    {center.category} · {center.location}
                  </div>
                </button>
              ))
            )}

            {isStaff && showNewCenter && (
              <form onSubmit={handleCreateCenter} className="qp-rail-form">
                <input
                  required
                  value={centerName}
                  onChange={(e) => setCenterName(e.target.value)}
                  placeholder="Center name"
                />
                <input
                  required
                  value={centerCategory}
                  onChange={(e) => setCenterCategory(e.target.value)}
                  placeholder="Category"
                />
                <input
                  required
                  value={centerLocation}
                  onChange={(e) => setCenterLocation(e.target.value)}
                  placeholder="Location"
                />
                <input
                  type="number"
                  min={1}
                  max={180}
                  value={avgMinutes}
                  onChange={(e) => setAvgMinutes(Number(e.target.value))}
                  placeholder="Avg minutes"
                />
                <button type="submit" className="qp-btn qp-btn-sm" style={{ width: "100%" }} disabled={busyAction}>
                  Create Center
                </button>
              </form>
            )}
          </div>
        </div>

        <div className="qp-operator-card">
          <div style={{ fontWeight: 700, fontSize: "0.9rem", color: "#fff" }}>{user.full_name}</div>
          <div className="qp-flex" style={{ justifyContent: "space-between", marginTop: 6 }}>
            <span className="qp-pill teal">{user.role.toUpperCase()}</span>
            <button
              type="button"
              onClick={handleLogout}
              style={{
                background: "transparent",
                color: "#cbd5e1",
                border: "1px solid rgba(255,255,255,0.2)",
                borderRadius: 8,
                padding: "4px 10px",
                fontSize: "0.78rem",
                cursor: "pointer",
              }}
            >
              Sign out
            </button>
          </div>
        </div>
      </aside>

      <main className="qp-main">
        {error && <div className="qp-error">{error}</div>}

        {!summary ? (
          <div className="qp-panel">
            <p className="qp-muted">Select or create a service center from the left rail.</p>
          </div>
        ) : (
          <>
            <header className="qp-header-bar">
              <div>
                <div className="qp-flex" style={{ gap: 10 }}>
                  <h1 style={{ margin: 0, fontSize: "1.38rem" }}>{summary.service_center.name}</h1>
                  <span className={`qp-pill ${wsConnected ? "live" : "warn"}`}>
                    <span className="qp-dot" />
                    {wsConnected ? "WS LIVE" : "STANDBY"}
                  </span>
                </div>
                <div className="qp-muted" style={{ marginTop: 3 }}>
                  {summary.service_center.category} · {summary.service_center.location}
                </div>
              </div>

              <form onSubmit={handleBookToken} className="qp-flex" style={{ flex: "1 1 320px", maxWidth: 480 }}>
                <input
                  className="qp-input"
                  style={{ flex: 1, minWidth: 180 }}
                  placeholder="Visitor note (e.g. Lab report check)..."
                  value={bookingNotes}
                  onChange={(e) => setBookingNotes(e.target.value)}
                />
                <button type="submit" className="qp-btn" disabled={busyAction}>
                  + Issue Token
                </button>
              </form>
            </header>

            <section className="qp-kpis">
              <div className="qp-kpi amber">
                <div className="qp-kpi-label">Waiting Queue</div>
                <div className="qp-kpi-num">{summary.waiting_count}</div>
              </div>
              <div className="qp-kpi emerald">
                <div className="qp-kpi-label">Currently Serving</div>
                <div className="qp-kpi-num">{summary.serving_tokens.length}</div>
              </div>
              <div className="qp-kpi">
                <div className="qp-kpi-label">Open Counters</div>
                <div className="qp-kpi-num">{summary.open_counters}</div>
              </div>
              <div className="qp-kpi">
                <div className="qp-kpi-label">Avg Turnaround</div>
                <div className="qp-kpi-num">{summary.service_center.avg_service_minutes}m</div>
              </div>
            </section>

            <section className="qp-serving-board">
              <div className="qp-panel-head" style={{ marginBottom: 4 }}>
                <h3>Active Lobby Display — Now Serving</h3>
                <span className="qp-pill teal">{summary.serving_tokens.length} active</span>
              </div>
              {summary.serving_tokens.length === 0 ? (
                <p className="qp-muted" style={{ marginBottom: 0 }}>
                  No tokens are currently called at a desk. Click <strong>Call Next</strong> on an open counter.
                </p>
              ) : (
                <div className="qp-ticket-grid">
                  {summary.serving_tokens.map((t) => (
                    <div key={t.id} className="qp-ticket-card">
                      <div>
                        <div className="qp-token-num">Token #{t.token_number}</div>
                        <div style={{ fontWeight: 600, fontSize: "0.86rem", marginTop: 2 }}>
                          {counters.find((c) => c.id === t.counter_id)?.name ?? `Counter ${t.counter_id ?? "-"}`}
                        </div>
                        {t.notes ? <div className="qp-muted">{t.notes}</div> : null}
                      </div>
                      {isStaff && jwt && (
                        <div className="qp-flex" style={{ gap: 6 }}>
                          <button
                            type="button"
                            className="qp-btn qp-btn-sm"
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
                            className="qp-btn qp-btn-danger qp-btn-sm"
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
                  ))}
                </div>
              )}
            </section>

            <div className="qp-columns">
              <div>
                <div className="qp-panel">
                  <div className="qp-panel-head">
                    <h3>Waiting Queue</h3>
                    <span className="qp-pill warn">{summary.waiting_tokens.length} waiting</span>
                  </div>
                  {summary.waiting_tokens.length === 0 ? (
                    <p className="qp-muted">Queue is currently clear.</p>
                  ) : (
                    summary.waiting_tokens.map((t) => (
                      <div key={t.id} className="qp-row-item">
                        <div>
                          <div className="qp-flex" style={{ gap: 8 }}>
                            <strong className="mono" style={{ fontSize: "1rem" }}>
                              Token #{t.token_number}
                            </strong>
                            <span className="qp-pill">
                              {t.position_ahead ?? 0} ahead · ~{t.estimated_wait_minutes ?? 0} min
                            </span>
                          </div>
                          {t.notes ? (
                            <div className="qp-muted" style={{ marginTop: 3 }}>
                              {t.notes}
                            </div>
                          ) : null}
                        </div>
                        {jwt && (isStaff || t.user_id === user.id) && (
                          <button
                            type="button"
                            className="qp-btn qp-btn-danger qp-btn-sm"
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

                <div className="qp-panel">
                  <div className="qp-panel-head">
                    <h3>My Recent Tokens</h3>
                    <span className="qp-muted">{myTokens.length} total</span>
                  </div>
                  {myTokens.length === 0 ? (
                    <p className="qp-muted" style={{ margin: 0 }}>
                      Tokens you issue or book for yourself appear here.
                    </p>
                  ) : (
                    myTokens.slice(0, 5).map((t) => (
                      <div key={t.id} className="qp-row-item">
                        <div className="qp-flex" style={{ gap: 8 }}>
                          <strong className="mono">Token #{t.token_number}</strong>
                          <span className="qp-pill teal">{t.status.toUpperCase()}</span>
                        </div>
                        <span className="qp-muted">
                          {t.status === "waiting"
                            ? `${t.position_ahead ?? 0} ahead · ~${t.estimated_wait_minutes ?? 0}m`
                            : t.queue_date}
                        </span>
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div>
                <div className="qp-panel">
                  <div className="qp-panel-head">
                    <h3>Service Desks</h3>
                    <span className="qp-muted">{counters.length} desks</span>
                  </div>
                  {counters.length === 0 ? (
                    <p className="qp-muted">No counters configured yet.</p>
                  ) : (
                    counters.map((counter) => (
                      <div key={counter.id} className="qp-row-item">
                        <div>
                          <div style={{ fontWeight: 700 }}>{counter.name}</div>
                          <span
                            className={`qp-pill ${
                              counter.status === "open" ? "live" : "warn"
                            }`}
                            style={{ marginTop: 4 }}
                          >
                            {counter.status.toUpperCase()}
                          </span>
                        </div>
                        {isStaff && jwt && (
                          <div className="qp-flex" style={{ gap: 8 }}>
                            <button
                              type="button"
                              className="qp-btn qp-btn-sm"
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
                              className="qp-input"
                              style={{ padding: "5px 8px", fontSize: "0.82rem" }}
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
                    <form onSubmit={handleCreateCounter} className="qp-flex" style={{ marginTop: 12 }}>
                      <input
                        className="qp-input"
                        style={{ flex: 1, minWidth: 160 }}
                        required
                        placeholder="Add desk (e.g. Lab Desk 3)"
                        value={counterName}
                        onChange={(e) => setCounterName(e.target.value)}
                      />
                      <button type="submit" className="qp-btn qp-btn-ghost qp-btn-sm" disabled={busyAction}>
                        + Add Desk
                      </button>
                    </form>
                  )}
                </div>

                <div className="qp-panel">
                  <div className="qp-panel-head">
                    <h3>Appointment Slots</h3>
                    {isStaff && jwt && (
                      <button
                        type="button"
                        className="qp-btn qp-btn-ghost qp-btn-sm"
                        onClick={() => setShowAddSlot((v) => !v)}
                      >
                        {showAddSlot ? "Hide Form" : "+ Add Slot"}
                      </button>
                    )}
                  </div>

                  {isStaff && jwt && showAddSlot && (
                    <form
                      onSubmit={(e) => {
                        e.preventDefault();
                        runAction(async () => {
                          await api.createSlot(jwt, summary.service_center.id, {
                            slot_date: slotDate,
                            start_time: slotStart,
                            end_time: slotEnd,
                          });
                          setShowAddSlot(false);
                          await refreshSelectedCenter(summary.service_center.id, jwt);
                        });
                      }}
                      className="qp-flex"
                      style={{
                        marginBottom: 14,
                        padding: 12,
                        borderRadius: 12,
                        background: "var(--surface-muted)",
                        border: "1px solid var(--border)",
                      }}
                    >
                      <input
                        type="date"
                        className="qp-input"
                        required
                        value={slotDate}
                        onChange={(e) => setSlotDate(e.target.value)}
                      />
                      <input
                        type="time"
                        className="qp-input"
                        required
                        value={slotStart}
                        onChange={(e) => setSlotStart(e.target.value)}
                      />
                      <input
                        type="time"
                        className="qp-input"
                        required
                        value={slotEnd}
                        onChange={(e) => setSlotEnd(e.target.value)}
                      />
                      <button type="submit" className="qp-btn qp-btn-sm" disabled={busyAction}>
                        Save Slot
                      </button>
                    </form>
                  )}

                  {slots.length === 0 ? (
                    <p className="qp-muted">No scheduled appointment slots yet.</p>
                  ) : (
                    slots.map((slot) => (
                      <div key={slot.id} className="qp-row-item">
                        <div>
                          <div className="mono" style={{ fontWeight: 600, fontSize: "0.88rem" }}>
                            {slot.slot_date} · {slot.start_time}–{slot.end_time}
                          </div>
                          <span
                            className={`qp-pill ${
                              slot.status === "available" ? "live" : "teal"
                            }`}
                            style={{ marginTop: 4 }}
                          >
                            {slot.status.toUpperCase()}
                          </span>
                        </div>
                        {jwt && (
                          <div className="qp-flex">
                            {slot.status === "available" && (
                              <button
                                type="button"
                                className="qp-btn qp-btn-sm"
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
                                className="qp-btn qp-btn-sm"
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
                </div>
              </div>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
