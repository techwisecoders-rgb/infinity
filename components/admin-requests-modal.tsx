"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";

type RequestRow = {
  id: string;
  sender_user_id?: string | null;
  sender_account_type?: string | null;
  sender_display_name?: string | null;
  sender_username?: string | null;
  sender_contact_phone?: string | null;
  sender_contact_email?: string | null;
  recipient_user_id?: string | null;
  recipient_account_type?: string | null;
  recipient_display_name?: string | null;
  recipient_username?: string | null;
  title: string;
  description?: string | null;
  category?: string | null;
  urgency?: string | null;
  status: string;
  parent_request_id?: string | null;
  admin_note?: string | null;
  created_at?: string | null;
  allotted_at?: string | null;
  resolved_at?: string | null;
};

type AccountOption = {
  id: string;
  display_name?: string | null;
  username?: string | null;
  account_type?: string | null;
  email?: string | null;
};

type Props = {
  mode: "received" | "send";
  users: AccountOption[];
  onClose: () => void;
  onModeChange: (m: "received" | "send") => void;
  onCountsChange?: (counts: { received: number; pending: number; sent: number }) => void;
  notify: (type: "ok" | "err", text: string) => void;
};

const STATUS_STYLE: Record<string, { bg: string; fg: string; label: string }> = {
  pending_admin: { bg: "rgba(245, 158, 11, 0.18)", fg: "#fbbf24", label: "Pending" },
  allotted: { bg: "rgba(59, 130, 246, 0.18)", fg: "#60a5fa", label: "Allotted" },
  completed: { bg: "rgba(16, 185, 129, 0.18)", fg: "#34d399", label: "Completed" },
  declined: { bg: "rgba(239, 68, 68, 0.18)", fg: "#f87171", label: "Declined" },
  cancelled: { bg: "rgba(148, 163, 184, 0.18)", fg: "#cbd5e1", label: "Cancelled" },
};

function fmtDate(val?: string | null) {
  if (!val) return "";
  try {
    return new Date(val).toLocaleString("en-IN", {
      day: "2-digit",
      month: "short",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return val;
  }
}

export default function AdminRequestsModal({
  mode,
  users,
  onClose,
  onModeChange,
  onCountsChange,
  notify,
}: Props) {
  const [received, setReceived] = useState<RequestRow[]>([]);
  const [sent, setSent] = useState<RequestRow[]>([]);
  const [loading, setLoading] = useState(false);
  const [statusFilter, setStatusFilter] = useState("all");

  // Send / Allot form state
  const [parentRequestId, setParentRequestId] = useState<string | null>(null);
  const [parentLabel, setParentLabel] = useState<string>("");
  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [category, setCategory] = useState("general");
  const [urgency, setUrgency] = useState<"normal" | "urgent">("normal");
  const [adminNote, setAdminNote] = useState("");
  const [recipientSearch, setRecipientSearch] = useState("");
  const [recipientTypeFilter, setRecipientTypeFilter] = useState("all");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);

  const loadRequests = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/admin/requests?box=all", { cache: "no-store" });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to load requests");
        return;
      }
      setReceived(data.received || []);
      setSent(data.sent || []);
      if (data.counts && onCountsChange) {
        onCountsChange(data.counts);
      }
    } catch {
      notify("err", "Network error loading requests");
    } finally {
      setLoading(false);
    }
  }, [notify, onCountsChange]);

  useEffect(() => {
    void loadRequests();
  }, [loadRequests]);

  const filteredReceived = useMemo(() => {
    if (statusFilter === "all") return received;
    return received.filter((r) => r.status === statusFilter);
  }, [received, statusFilter]);

  const filteredUsers = useMemo(() => {
    const q = recipientSearch.trim().toLowerCase();
    return users.filter((u) => {
      const acctType = String(u.account_type || "personal").toLowerCase();
      if (recipientTypeFilter !== "all" && acctType !== recipientTypeFilter) return false;
      if (!q) return true;
      return (
        String(u.display_name || "").toLowerCase().includes(q) ||
        String(u.username || "").toLowerCase().includes(q) ||
        String(u.email || "").toLowerCase().includes(q) ||
        acctType.includes(q)
      );
    });
  }, [users, recipientSearch, recipientTypeFilter]);

  const toggleRecipient = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  };

  const handleAllotFromReceived = (req: RequestRow) => {
    setParentRequestId(req.id);
    setParentLabel(
      `${req.sender_display_name || req.sender_username || "User"} (${req.sender_account_type || "personal"})`
    );
    setTitle(req.title || "");
    setDescription(req.description || "");
    setCategory(req.category || "general");
    setUrgency(req.urgency === "urgent" ? "urgent" : "normal");
    setAdminNote(req.admin_note || "");
    setSelectedIds([]);
    onModeChange("send");
  };

  const resetSendForm = () => {
    setParentRequestId(null);
    setParentLabel("");
    setTitle("");
    setDescription("");
    setCategory("general");
    setUrgency("normal");
    setAdminNote("");
    setSelectedIds([]);
  };

  const handleSendSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!title.trim()) {
      notify("err", "Please enter a request title.");
      return;
    }
    if (selectedIds.length === 0) {
      notify("err", "Please select at least one mapped account.");
      return;
    }
    setSubmitting(true);
    try {
      const res = await fetch("/api/admin/requests", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          recipient_user_ids: selectedIds,
          title: title.trim(),
          description: description.trim(),
          category: category.trim() || "general",
          urgency,
          admin_note: adminNote.trim(),
          parent_request_id: parentRequestId,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to send request");
        return;
      }
      notify(
        "ok",
        `Request allotted to ${selectedIds.length} account${selectedIds.length > 1 ? "s" : ""}.`
      );
      resetSendForm();
      await loadRequests();
    } catch {
      notify("err", "Network error sending request");
    } finally {
      setSubmitting(false);
    }
  };

  const handleUpdateStatus = async (id: string, status: string) => {
    try {
      const res = await fetch(`/api/admin/requests/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ status }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to update request");
        return;
      }
      notify("ok", `Marked as ${status}.`);
      await loadRequests();
    } catch {
      notify("err", "Network error updating request");
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Delete this request permanently?")) return;
    try {
      const res = await fetch(`/api/admin/requests/${id}`, { method: "DELETE" });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        notify("err", data.error || "Failed to delete request");
        return;
      }
      notify("ok", "Request deleted.");
      await loadRequests();
    } catch {
      notify("err", "Network error deleting request");
    }
  };

  const pendingCount = received.filter((r) => r.status === "pending_admin").length;

  return (
    <div
      style={{
        position: "fixed",
        inset: 0,
        zIndex: 9999,
        background: "rgba(3, 7, 18, 0.82)",
        backdropFilter: "blur(6px)",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        padding: 16,
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: "min(1040px, 100%)",
          maxHeight: "90vh",
          background: "#0f172a",
          border: "1px solid #334155",
          borderRadius: 14,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
          color: "#f8fafc",
          boxShadow: "0 24px 60px rgba(0,0,0,0.65)",
        }}
      >
        {/* Header */}
        <div
          style={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            padding: "14px 20px",
            borderBottom: "1px solid #1e293b",
            background: "#0b1220",
            gap: 12,
            flexWrap: "wrap",
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <button
              type="button"
              onClick={() => onModeChange("received")}
              className={`adm-btn ${mode === "received" ? "adm-btn-primary" : "adm-btn-secondary"}`}
            >
              Received Requests ({received.length})
              {pendingCount > 0 ? ` • ${pendingCount} Pending` : ""}
            </button>
            <button
              type="button"
              onClick={() => onModeChange("send")}
              className={`adm-btn ${mode === "send" ? "adm-btn-primary" : "adm-btn-secondary"}`}
            >
              Send Requests ({sent.length})
            </button>
            <button type="button" onClick={() => void loadRequests()} className="adm-btn adm-btn-secondary">
              Refresh
            </button>
          </div>
          <button type="button" onClick={onClose} className="adm-btn adm-btn-secondary">
            ✕ Close
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: 20, overflowY: "auto", flex: 1 }}>
          {mode === "received" ? (
            <div>
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14, gap: 10, flexWrap: "wrap" }}>
                <h2 style={{ margin: 0, fontSize: "1.1rem" }}>Requests Received from Users</h2>
                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="adm-select"
                  style={{ width: 170 }}
                >
                  <option value="all">All Statuses</option>
                  <option value="pending_admin">Pending Admin</option>
                  <option value="allotted">Allotted</option>
                  <option value="completed">Completed</option>
                  <option value="declined">Declined</option>
                  <option value="cancelled">Cancelled</option>
                </select>
              </div>

              {loading && received.length === 0 ? (
                <p style={{ color: "#94a3b8" }}>Loading received requests…</p>
              ) : filteredReceived.length === 0 ? (
                <div style={{ padding: 36, textAlign: "center", border: "1px dashed #334155", borderRadius: 10, color: "#94a3b8" }}>
                  No received requests yet.
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                  {filteredReceived.map((r) => {
                    const st = STATUS_STYLE[r.status] || STATUS_STYLE.pending_admin;
                    return (
                      <div
                        key={r.id}
                        style={{
                          background: "#111827",
                          border: "1px solid #1e293b",
                          borderRadius: 10,
                          padding: 14,
                        }}
                      >
                        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10, flexWrap: "wrap" }}>
                          <div>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <strong style={{ fontSize: "0.98rem" }}>{r.title}</strong>
                              <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: 999, background: st.bg, color: st.fg, fontWeight: 700 }}>
                                {st.label}
                              </span>
                              {r.urgency === "urgent" && (
                                <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: 999, background: "rgba(239,68,68,0.2)", color: "#fca5a5", fontWeight: 700 }}>
                                  URGENT
                                </span>
                              )}
                              <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: 999, background: "rgba(14,165,233,0.16)", color: "#7dd3fc", fontWeight: 600 }}>
                                {r.sender_account_type || "personal"}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.8rem", color: "#94a3b8", marginTop: 4 }}>
                              From: <strong style={{ color: "#e2e8f0" }}>{r.sender_display_name || "User"}</strong>
                              {r.sender_username ? ` (@${r.sender_username})` : ""}
                              {r.sender_contact_phone ? ` • ${r.sender_contact_phone}` : ""}
                              {r.sender_contact_email ? ` • ${r.sender_contact_email}` : ""}
                              {" • "}
                              {fmtDate(r.created_at)}
                            </div>
                          </div>
                          <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                            <button
                              type="button"
                              onClick={() => handleAllotFromReceived(r)}
                              className="adm-btn adm-btn-success"
                              style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                            >
                              Allot / Send →
                            </button>
                            {r.status !== "completed" && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateStatus(r.id, "completed")}
                                className="adm-btn adm-btn-secondary"
                                style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                              >
                                Complete
                              </button>
                            )}
                            {r.status !== "declined" && (
                              <button
                                type="button"
                                onClick={() => void handleUpdateStatus(r.id, "declined")}
                                className="adm-btn adm-btn-secondary"
                                style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                              >
                                Decline
                              </button>
                            )}
                            <button
                              type="button"
                              onClick={() => void handleDelete(r.id)}
                              className="adm-btn adm-btn-danger"
                              style={{ fontSize: "0.78rem", padding: "6px 10px" }}
                            >
                              Delete
                            </button>
                          </div>
                        </div>
                        {r.description && (
                          <p style={{ margin: "10px 0 0", fontSize: "0.88rem", color: "#cbd5e1", whiteSpace: "pre-wrap" }}>
                            {r.description}
                          </p>
                        )}
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
              <form
                onSubmit={handleSendSubmit}
                style={{
                  background: "#111827",
                  border: "1px solid #1e293b",
                  borderRadius: 12,
                  padding: 16,
                  display: "flex",
                  flexDirection: "column",
                  gap: 12,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
                  <h2 style={{ margin: 0, fontSize: "1.05rem" }}>
                    {parentRequestId
                      ? `Allot Received Request (from ${parentLabel})`
                      : "Send / Allot Request to Accounts"}
                  </h2>
                  {parentRequestId && (
                    <button type="button" onClick={resetSendForm} className="adm-btn adm-btn-secondary" style={{ fontSize: "0.78rem" }}>
                      Clear Allotment
                    </button>
                  )}
                </div>

                <div style={{ display: "grid", gridTemplateColumns: "1fr 160px 160px", gap: 10 }}>
                  <input
                    className="adm-input"
                    placeholder="Request title / subject *"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    required
                  />
                  <input
                    className="adm-input"
                    placeholder="Category"
                    value={category}
                    onChange={(e) => setCategory(e.target.value)}
                  />
                  <select
                    className="adm-select"
                    value={urgency}
                    onChange={(e) => setUrgency(e.target.value === "urgent" ? "urgent" : "normal")}
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <textarea
                  className="adm-input"
                  rows={3}
                  placeholder="Request description / details..."
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                />

                <input
                  className="adm-input"
                  placeholder="Optional admin note for recipient(s)..."
                  value={adminNote}
                  onChange={(e) => setAdminNote(e.target.value)}
                />

                {/* Mapped account selector */}
                <div style={{ border: "1px solid #334155", borderRadius: 10, padding: 12, background: "#0b1220" }}>
                  <div style={{ display: "flex", gap: 8, marginBottom: 10, flexWrap: "wrap", alignItems: "center" }}>
                    <strong style={{ fontSize: "0.86rem" }}>
                      Select Mapped Accounts ({selectedIds.length} selected)
                    </strong>
                    <input
                      className="adm-input"
                      style={{ flex: 1, minWidth: 180 }}
                      placeholder="Search by name, username, email..."
                      value={recipientSearch}
                      onChange={(e) => setRecipientSearch(e.target.value)}
                    />
                    <select
                      className="adm-select"
                      style={{ width: 150 }}
                      value={recipientTypeFilter}
                      onChange={(e) => setRecipientTypeFilter(e.target.value)}
                    >
                      <option value="all">All Types</option>
                      <option value="personal">User / Personal</option>
                      <option value="student">Student</option>
                      <option value="creator">Work / Creator</option>
                      <option value="business">Business</option>
                      <option value="government">Government</option>
                      <option value="company">Company Seed</option>
                    </select>
                  </div>
                  <div style={{ maxHeight: 190, overflowY: "auto", display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(220px, 1fr))", gap: 6 }}>
                    {filteredUsers.map((u) => {
                      const checked = selectedIds.includes(u.id);
                      return (
                        <label
                          key={u.id}
                          style={{
                            display: "flex",
                            alignItems: "center",
                            gap: 8,
                            padding: "6px 10px",
                            borderRadius: 8,
                            border: `1px solid ${checked ? "#00f0ff" : "#1e293b"}`,
                            background: checked ? "rgba(0, 240, 255, 0.1)" : "#111827",
                            cursor: "pointer",
                            fontSize: "0.82rem",
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={() => toggleRecipient(u.id)}
                          />
                          <div style={{ minWidth: 0 }}>
                            <div style={{ fontWeight: 700, whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              {u.display_name || u.username || "Account"}
                            </div>
                            <div style={{ color: "#94a3b8", fontSize: "0.74rem", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
                              @{u.username || "user"} • {u.account_type || "personal"}
                            </div>
                          </div>
                        </label>
                      );
                    })}
                  </div>
                </div>

                <div style={{ display: "flex", justifyContent: "flex-end" }}>
                  <button
                    type="submit"
                    disabled={submitting || selectedIds.length === 0}
                    className="adm-btn adm-btn-success"
                  >
                    {submitting
                      ? "Sending…"
                      : `Send Request to ${selectedIds.length || 0} Account${selectedIds.length === 1 ? "" : "s"}`}
                  </button>
                </div>
              </form>

              <div>
                <h3 style={{ margin: "0 0 10px", fontSize: "1rem" }}>Sent / Allotted Requests History ({sent.length})</h3>
                {sent.length === 0 ? (
                  <p style={{ color: "#94a3b8", fontSize: "0.88rem" }}>No requests allotted yet.</p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    {sent.map((r) => {
                      const st = STATUS_STYLE[r.status] || STATUS_STYLE.allotted;
                      return (
                        <div
                          key={r.id}
                          style={{
                            background: "#111827",
                            border: "1px solid #1e293b",
                            borderRadius: 10,
                            padding: 12,
                            display: "flex",
                            justifyContent: "space-between",
                            alignItems: "center",
                            gap: 10,
                            flexWrap: "wrap",
                          }}
                        >
                          <div style={{ minWidth: 0 }}>
                            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                              <strong>{r.title}</strong>
                              <span style={{ fontSize: "0.72rem", padding: "2px 8px", borderRadius: 999, background: st.bg, color: st.fg, fontWeight: 700 }}>
                                {st.label}
                              </span>
                            </div>
                            <div style={{ fontSize: "0.78rem", color: "#94a3b8", marginTop: 3 }}>
                              To: <strong style={{ color: "#e2e8f0" }}>{r.recipient_display_name || "Account"}</strong>
                              {r.recipient_username ? ` (@${r.recipient_username})` : ""} ({r.recipient_account_type || "personal"})
                              {" • "}
                              From: {r.sender_display_name || "Admin"}
                              {" • "}
                              {fmtDate(r.allotted_at || r.created_at)}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => void handleDelete(r.id)}
                            className="adm-btn adm-btn-danger"
                            style={{ fontSize: "0.75rem", padding: "5px 9px" }}
                          >
                            Delete
                          </button>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
