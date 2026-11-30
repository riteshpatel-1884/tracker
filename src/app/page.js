"use client";

import { useCallback, useEffect, useState } from "react";

const STATUSES = ["Applied", "Interview", "Offer", "Rejected"];
const THEME_KEY = "job-tracker-theme";
const TZ = "Asia/Kolkata";

// Current date + time in IST, formatted for <input type="datetime-local">
const nowIST = () =>
  new Date()
    .toLocaleString("sv-SE", { timeZone: TZ })
    .slice(0, 16)
    .replace(" ", "T");

// Show a saved IST date/time nicely (also handles date-only entries)
const formatIST = (v) => {
  if (!v) return "-";
  if (v.length === 10) {
    return new Date(`${v}T00:00:00+05:30`).toLocaleDateString("en-IN", {
      timeZone: TZ,
      day: "2-digit",
      month: "short",
      year: "numeric",
    });
  }
  return new Date(`${v}:00+05:30`).toLocaleString("en-IN", {
    timeZone: TZ,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
  });
};

// Small helper for talking to our API routes
async function api(url, options = {}) {
  const res = await fetch(url, {
    cache: "no-store",
    headers: { "Content-Type": "application/json" },
    ...options,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || "Something went wrong.");
    err.status = res.status;
    throw err;
  }
  return data;
}

const emptyForm = {
  company: "",
  role: "",
  date: "",
  status: "Applied",
  link: "",
  email: "",
  jd: "",
};

// Only allow normal web links in href
const isWebLink = (v) => /^https?:\/\//i.test(v || "");

// Stable avatar hue from the company name
const hueOf = (s) => {
  let h = 0;
  for (const c of s || "") h = (h * 31 + c.charCodeAt(0)) % 360;
  return h;
};

export default function Home() {
  const [jobs, setJobs] = useState([]);
  const [isAdmin, setIsAdmin] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const [form, setForm] = useState(emptyForm);
  const [showForm, setShowForm] = useState(false);
  const [filter, setFilter] = useState("All");
  const [query, setQuery] = useState("");
  const [fromDate, setFromDate] = useState("");
  const [toDate, setToDate] = useState("");
  const [sort, setSort] = useState("newest");
  const [open, setOpen] = useState(null); // id of the job whose JD is expanded

  const [showLogin, setShowLogin] = useState(false);
  const [password, setPassword] = useState("");

  const [theme, setTheme] = useState("light");
  const [themeReady, setThemeReady] = useState(false);

  // Get the latest jobs from the server
  const load = useCallback(async () => {
    try {
      const data = await api("/api/jobs");
      setJobs(data.jobs);
      setIsAdmin(data.isAdmin);
      setError("");
    } catch (e) {
      setError(e.message);
    } finally {
      setLoaded(true);
    }
  }, []);

  // On first load: theme, current IST time and jobs
  useEffect(() => {
    try {
      const savedTheme = localStorage.getItem(THEME_KEY);
      const prefersDark = window.matchMedia(
        "(prefers-color-scheme: dark)"
      ).matches;
      setTheme(savedTheme || (prefersDark ? "dark" : "light"));
    } catch (e) {
      console.error("Could not read theme", e);
    }
    setThemeReady(true);
    setForm((f) => ({ ...f, date: nowIST() }));
    load();
  }, [load]);

  // Refresh when you come back to the tab, so changes from other devices show up
  useEffect(() => {
    window.addEventListener("focus", load);
    return () => window.removeEventListener("focus", load);
  }, [load]);

  // Apply + save theme
  useEffect(() => {
    if (!themeReady) return;
    document.documentElement.setAttribute("data-theme", theme);
    try {
      localStorage.setItem(THEME_KEY, theme);
    } catch (e) {
      console.error("Could not save theme", e);
    }
  }, [theme, themeReady]);

  const toggleTheme = () => setTheme(theme === "dark" ? "light" : "dark");

  // Run an action and show any error. If the login expired, drop back to view-only.
  const run = async (action) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e) {
      setError(e.message);
      if (e.status === 401) setIsAdmin(false);
    } finally {
      setBusy(false);
    }
  };

  const handleChange = (e) =>
    setForm({ ...form, [e.target.name]: e.target.value });

  const login = (e) => {
    e.preventDefault();
    run(async () => {
      await api("/api/login", {
        method: "POST",
        body: JSON.stringify({ password }),
      });
      setPassword("");
      setShowLogin(false);
      await load();
    });
  };

  const logout = () =>
    run(async () => {
      await api("/api/login", { method: "DELETE" });
      setIsAdmin(false);
      setShowForm(false);
    });

  const addJob = (e) => {
    e.preventDefault();
    run(async () => {
      const data = await api("/api/jobs", {
        method: "POST",
        body: JSON.stringify(form),
      });
      setJobs(data.jobs);
      setForm({ ...emptyForm, date: nowIST() });
      setShowForm(false);
    });
  };

  const updateStatus = (id, status) =>
    run(async () => {
      const data = await api("/api/jobs", {
        method: "PATCH",
        body: JSON.stringify({ id, status }),
      });
      setJobs(data.jobs);
    });

  const deleteJob = (job) => {
    if (!window.confirm(`Delete ${job.role} at ${job.company}?`)) return;
    run(async () => {
      const data = await api("/api/jobs", {
        method: "DELETE",
        body: JSON.stringify({ id: job.id }),
      });
      setJobs(data.jobs);
    });
  };

  // Search + date range apply first; the status tabs then narrow things down further
  const needle = query.trim().toLowerCase();
  const matchesSearch = (j) =>
    !needle ||
    [j.company, j.role, j.email, j.jd, j.link].some((v) =>
      (v || "").toLowerCase().includes(needle)
    );
  const matchesDates = (j) => {
    const d = (j.date || "").slice(0, 10);
    if (fromDate && (!d || d < fromDate)) return false;
    if (toDate && (!d || d > toDate)) return false;
    return true;
  };
  const searched = jobs.filter((j) => matchesSearch(j) && matchesDates(j));
  const count = (s) => searched.filter((j) => j.status === s).length;
  const total = (s) => jobs.filter((j) => j.status === s).length;

  const sorters = {
    newest: (a, b) => (b.date || "").localeCompare(a.date || ""),
    oldest: (a, b) => (a.date || "").localeCompare(b.date || ""),
    company: (a, b) => a.company.localeCompare(b.company),
    status: (a, b) =>
      STATUSES.indexOf(a.status) - STATUSES.indexOf(b.status) ||
      (b.date || "").localeCompare(a.date || ""),
  };

  const visible = (filter === "All"
    ? searched
    : searched.filter((j) => j.status === filter)
  )
    .slice()
    .sort(sorters[sort]);

  const hasActiveFilters =
    needle || fromDate || toDate || filter !== "All" || sort !== "newest";
  const clearFilters = () => {
    setQuery("");
    setFromDate("");
    setToDate("");
    setFilter("All");
    setSort("newest");
  };

  const interviewRate = jobs.length
    ? Math.round(((total("Interview") + total("Offer")) / jobs.length) * 100)
    : 0;

  return (
    <main className="jt-main">
      {/* Top bar */}
      <header className="jt-header">
        <div className="jt-brand">
          <span className="jt-logo" aria-hidden="true">
            <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <rect x="3" y="7" width="18" height="13" rx="3" />
              <path d="M9 7V5a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v2" />
              <path d="M3 13h18" />
            </svg>
          </span>
          <div>
            <h1 className="jt-title">Job Tracker</h1>
            <p className="jt-sub">Every application, one clear view.</p>
          </div>
        </div>
        <div className="jt-header-actions">
          <span className={`jt-badge ${isAdmin ? "jt-badge-admin" : ""}`}>
            <i className="jt-dot" />
            {isAdmin ? "Admin" : "View only"}
          </span>
          {isAdmin ? (
            <button type="button" className="jt-ghost" onClick={logout}>
              Log out
            </button>
          ) : (
            <button
              type="button"
              className="jt-ghost"
              onClick={() => setShowLogin(!showLogin)}
            >
              Admin login
            </button>
          )}
          <button
            type="button"
            className="jt-icon-btn"
            onClick={toggleTheme}
            aria-label="Toggle light and dark theme"
            title={theme === "dark" ? "Switch to light" : "Switch to dark"}
          >
            {theme === "dark" ? "☀" : "☾"}
          </button>
        </div>
      </header>

      {error && <div className="jt-error" role="alert">{error}</div>}

      {!isAdmin && showLogin && (
        <form className="jt-card jt-login" onSubmit={login}>
          <input
            type="password"
            placeholder="Admin password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            autoFocus
            required
          />
          <button type="submit" className="jt-primary" disabled={busy}>
            Log in
          </button>
        </form>
      )}

      {/* Overview */}
      <section className="jt-overview">
        <div className="jt-hero-stat">
          <span className="jt-stat-label">Total applications</span>
          <span className="jt-hero-num">{jobs.length}</span>
          <span className="jt-hero-note">
            {jobs.length ? `${interviewRate}% reached interview or offer` : "Nothing tracked yet"}
          </span>
          <div className="jt-pipeline" aria-hidden="true">
            {STATUSES.map((s) => (
              <span
                key={s}
                className={`jt-seg jt-seg-${s.toLowerCase()}`}
                style={{ flexGrow: total(s) }}
              />
            ))}
          </div>
        </div>
        {STATUSES.map((s) => (
          <div className="jt-stat" key={s}>
            <span className={`jt-stat-chip jt-status-${s.toLowerCase()}`}>{s}</span>
            <span className="jt-stat-num">{total(s)}</span>
          </div>
        ))}
      </section>

      {/* Add form */}
      {isAdmin && (
        <section className="jt-add">
          {!showForm ? (
            <button
              type="button"
              className="jt-primary jt-add-btn"
              onClick={() => setShowForm(true)}
            >
              <span aria-hidden="true">＋</span> New application
            </button>
          ) : (
            <form className="jt-card jt-form" onSubmit={addJob}>
              <div className="jt-form-head jt-full">
                <h2 className="jt-card-title">New application</h2>
                <button
                  type="button"
                  className="jt-icon-btn"
                  aria-label="Close form"
                  onClick={() => setShowForm(false)}
                >
                  ✕
                </button>
              </div>
              <label className="jt-field">
                <span>Company</span>
                <input
                  name="company"
                  placeholder="e.g. Google"
                  value={form.company}
                  onChange={handleChange}
                  required
                  autoFocus
                />
              </label>
              <label className="jt-field">
                <span>Role</span>
                <input
                  name="role"
                  placeholder="e.g. Frontend Developer"
                  value={form.role}
                  onChange={handleChange}
                  required
                />
              </label>
              <label className="jt-field">
                <span>Applied on (IST)</span>
                <input
                  type="datetime-local"
                  name="date"
                  value={form.date}
                  onChange={handleChange}
                  required
                />
              </label>
              <label className="jt-field">
                <span>Status</span>
                <select name="status" value={form.status} onChange={handleChange}>
                  {STATUSES.map((s) => (
                    <option key={s}>{s}</option>
                  ))}
                </select>
              </label>
              <label className="jt-field">
                <span>Application link</span>
                <input
                  type="text"
                  inputMode="url"
                  name="link"
                  placeholder="https://company.com/careers/123"
                  value={form.link}
                  onChange={handleChange}
                />
              </label>
              <label className="jt-field">
                <span>HR / company email</span>
                <input
                  type="email"
                  name="email"
                  placeholder="hr@company.com"
                  value={form.email}
                  onChange={handleChange}
                />
              </label>
              <label className="jt-field jt-full">
                <span>Job description</span>
                <textarea
                  name="jd"
                  placeholder="Paste the job description here. Expand any card later to read it."
                  value={form.jd}
                  onChange={handleChange}
                  rows={4}
                />
              </label>
              <div className="jt-form-actions jt-full">
                <button type="submit" className="jt-primary" disabled={busy}>
                  Save application
                </button>
                <button
                  type="button"
                  className="jt-ghost"
                  onClick={() => setForm({ ...form, date: nowIST() })}
                >
                  Set to current IST time
                </button>
              </div>
            </form>
          )}
        </section>
      )}

      {/* Search + filters */}
      <div className="jt-toolbar">
        <div className="jt-search">
          <span className="jt-search-icon" aria-hidden="true">⌕</span>
          <input
            type="search"
            placeholder="Search company, role, email or job description…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Search applications"
          />
        </div>
        <label className="jt-toolbar-field">
          <span>From</span>
          <input
            type="date"
            value={fromDate}
            max={toDate || undefined}
            onChange={(e) => setFromDate(e.target.value)}
          />
        </label>
        <label className="jt-toolbar-field">
          <span>To</span>
          <input
            type="date"
            value={toDate}
            min={fromDate || undefined}
            onChange={(e) => setToDate(e.target.value)}
          />
        </label>
        <label className="jt-toolbar-field">
          <span>Sort</span>
          <select value={sort} onChange={(e) => setSort(e.target.value)}>
            <option value="newest">Newest first</option>
            <option value="oldest">Oldest first</option>
            <option value="company">Company A–Z</option>
            <option value="status">Status</option>
          </select>
        </label>
      </div>

      <div className="jt-filters" role="tablist" aria-label="Filter by status">
        {["All", ...STATUSES].map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={filter === s}
            onClick={() => setFilter(s)}
            className={filter === s ? "jt-active-filter" : ""}
          >
            {s}
            <span className="jt-pill-count">
              {s === "All" ? searched.length : count(s)}
            </span>
          </button>
        ))}
        {hasActiveFilters && (
          <button type="button" className="jt-clear" onClick={clearFilters}>
            Clear filters
          </button>
        )}
      </div>

      {loaded && jobs.length > 0 && (
        <p className="jt-result-count" aria-live="polite">
          Showing {visible.length} of {jobs.length}{" "}
          {jobs.length === 1 ? "application" : "applications"}
        </p>
      )}

      {/* List */}
      {!loaded ? (
        <div className="jt-card jt-empty">Loading applications…</div>
      ) : visible.length === 0 ? (
        <div className="jt-card jt-empty">
          {jobs.length === 0
            ? isAdmin
              ? "No applications yet. Add your first one above."
              : "No applications yet."
            : "No applications match your search or filters."}
        </div>
      ) : (
        <ul className="jt-list">
          {visible.map((job) => {
            const expanded = open === job.id;
            const hasJd = job.jd && job.jd.trim();
            return (
              <li
                key={job.id}
                className={`jt-job jt-edge-${job.status.toLowerCase()}`}
              >
                <div className="jt-job-row">
                  <span
                    className="jt-avatar"
                    style={{
                      "--h": hueOf(job.company),
                    }}
                  >
                    {job.company.trim().charAt(0).toUpperCase()}
                  </span>

                  <div className="jt-job-main">
                    <h3 className="jt-job-role">{job.role}</h3>
                    <p className="jt-job-company">
                      {job.company}
                      <span className="jt-sep">·</span>
                      <span className="jt-date">{formatIST(job.date)}</span>
                    </p>
                  </div>

                  <div className="jt-job-links">
                    {isWebLink(job.link) && (
                      <a href={job.link} target="_blank" rel="noopener noreferrer">
                        Apply link ↗
                      </a>
                    )}
                    {job.email && <a href={`mailto:${job.email}`}>{job.email}</a>}
                  </div>

                  <div className="jt-job-actions">
                    {isAdmin ? (
                      <select
                        className={`jt-status jt-status-${job.status.toLowerCase()}`}
                        value={job.status}
                        disabled={busy}
                        onChange={(e) => updateStatus(job.id, e.target.value)}
                        aria-label={`Status for ${job.role} at ${job.company}`}
                      >
                        {STATUSES.map((s) => (
                          <option key={s}>{s}</option>
                        ))}
                      </select>
                    ) : (
                      <span
                        className={`jt-status jt-status-static jt-status-${job.status.toLowerCase()}`}
                      >
                        {job.status}
                      </span>
                    )}
                    <button
                      type="button"
                      className="jt-icon-btn jt-small"
                      aria-expanded={expanded}
                      aria-label="Toggle job description"
                      title="Job description"
                      onClick={() => setOpen(expanded ? null : job.id)}
                    >
                      {expanded ? "▴" : "▾"}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        className="jt-delete"
                        disabled={busy}
                        onClick={() => deleteJob(job)}
                        aria-label={`Delete ${job.role} at ${job.company}`}
                      >
                        Delete
                      </button>
                    )}
                  </div>
                </div>

                {expanded && (
                  <div className="jt-jd">
                    <span className="jt-jd-label">Job description</span>
                    <div className="jt-jd-body">
                      {hasJd ? job.jd : "No job description saved."}
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </main>
  );
}