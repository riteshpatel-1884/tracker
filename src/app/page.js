"use client";

import { useCallback, useEffect, useState } from "react";
import Charts from "./components/Charts";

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
      <header className="jt-header">
        <div>
          <h1 className="jt-title">Job Tracker</h1>
          <p className="jt-sub">
            {jobs.length} {jobs.length === 1 ? "application" : "applications"}
            {jobs.length > 0 && <> · {interviewRate}% reached interview or offer</>}
          </p>
        </div>
        <div className="jt-header-actions">
          <span className="jt-badge">{isAdmin ? "Admin" : "View only"}</span>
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
            className="jt-ghost"
            onClick={toggleTheme}
            aria-label="Toggle light and dark theme"
          >
            {theme === "dark" ? "Light" : "Dark"}
          </button>
        </div>
      </header>

      {error && <div className="jt-error" role="alert">{error}</div>}

      {!isAdmin && showLogin && (
        <form className="jt-login" onSubmit={login}>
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

      <section className="jt-stats">
        <div className="jt-stat">
          <span className="jt-stat-num">{jobs.length}</span>
          <span className="jt-stat-label">Total</span>
        </div>
        {STATUSES.map((s) => (
          <div className="jt-stat" key={s}>
            <span className="jt-stat-num">{total(s)}</span>
            <span className="jt-stat-label">
              <i className={`jt-mark jt-mark-${s.toLowerCase()}`} />
              {s}
            </span>
          </div>
        ))}
      </section>

      {loaded && <Charts jobs={jobs} />}

      {isAdmin && (
        <section className="jt-add">
          {!showForm ? (
            <button
              type="button"
              className="jt-primary"
              onClick={() => setShowForm(true)}
            >
              + New application
            </button>
          ) : (
            <form className="jt-form" onSubmit={addJob}>
              <div className="jt-form-head jt-full">
                <h2 className="jt-card-title">New application</h2>
                <button
                  type="button"
                  className="jt-link-btn"
                  onClick={() => setShowForm(false)}
                >
                  Cancel
                </button>
              </div>
              <label className="jt-field">
                <span>Company</span>
                <input
                  name="company"
                  placeholder="Google"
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
                  placeholder="Frontend Developer"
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
                  placeholder="company.com/careers/123"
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
                  placeholder="Paste the job description. Open any row later to read it."
                  value={form.jd}
                  onChange={handleChange}
                  rows={4}
                />
              </label>
              <div className="jt-form-actions jt-full">
                <button type="submit" className="jt-primary" disabled={busy}>
                  Save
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

      <div className="jt-toolbar">
        <div className="jt-search">
          <input
  type="search"
  placeholder="Search company, role, email or description"
  value={query}
  onChange={(e) => setQuery(e.target.value)}
  aria-label="Search applications"
  suppressHydrationWarning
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
            <option value="newest">Newest</option>
            <option value="oldest">Oldest</option>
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
            Clear
          </button>
        )}
      </div>

      {!loaded ? (
        <div className="jt-empty">Loading…</div>
      ) : visible.length === 0 ? (
        <div className="jt-empty">
          {jobs.length === 0
            ? isAdmin
              ? "No applications yet. Add your first one above."
              : "No applications yet."
            : "No applications match your search or filters."}
        </div>
      ) : (
        <ul className="jt-list">
          {visible.map((job, idx) => {
            const expanded = open === job.id;
            const hasJd = job.jd && job.jd.trim();
            return (
              <li key={job.id} className="jt-job">
                <div className="jt-job-row">
                  <span className="jt-idx">{String(idx + 1).padStart(2, "0")}</span>

                  <div className="jt-job-main">
                    <h3 className="jt-job-role">{job.company}</h3>
                    <p className="jt-job-company">{job.role}</p>
                  </div>

                  <span className="jt-date">{formatIST(job.date)}</span>

                  <div className="jt-job-links">
                    {isWebLink(job.link) && (
                      <a href={job.link} target="_blank" rel="noopener noreferrer">
                        Apply link ↗
                      </a>
                    )}
                    {job.email && <a href={`mailto:${job.email}`}>{job.email}</a>}
                    {!isWebLink(job.link) && !job.email && (
                      <span className="jt-none">—</span>
                    )}
                  </div>

                  <div className="jt-job-actions">
                    {isAdmin ? (
                      <select
                        className="jt-status"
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
                      <span className="jt-status-static">
                        <i className={`jt-mark jt-mark-${job.status.toLowerCase()}`} />
                        {job.status}
                      </span>
                    )}
                    <button
                      type="button"
                      className="jt-link-btn"
                      aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : job.id)}
                    >
                      {expanded ? "Hide JD" : "View JD"}
                    </button>
                    {isAdmin && (
                      <button
                        type="button"
                        className="jt-link-btn jt-delete"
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