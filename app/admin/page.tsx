"use client";

import React, { useCallback, useEffect, useState } from "react";
import "./admin.css";
import AdminRequestsModal from "@/components/admin-requests-modal";

type AdminStats = {
  users: number;
  businesses: number;
  catalogItems: number;
  workers: number;
  posts: number;
  comments: number;
  networks: number;
  teams: number;
  productOrders: number;
  serviceOrders: number;
  directMessages: number;
  reportedContent: number;
  platformSettings: number;
};

type UserSummary = {
  id: string;
  email?: string;
  username?: string | null;
  display_name?: string | null;
  bio?: string | null;
  avatar_url?: string | null;
  location?: string | null;
  account_type?: string;
  is_verified?: boolean;
  verification_tier?: string;
  contact_phone?: string | null;
  contact_email?: string | null;
  is_banned?: boolean;
  banned_until?: string | null;
  has_business?: boolean;
  business_name?: string | null;
  has_work?: boolean;
  work_profession?: string | null;
  admin_role?: string | null;
  created_at?: string | null;
};

type UserFullDetail = {
  authUser: Record<string, unknown> | null;
  profile: Record<string, unknown> | null;
  settings: Record<string, unknown> | null;
  privacySettings: Record<string, unknown> | null;
  adminRole: Record<string, unknown> | null;
  businessProfile: Record<string, unknown> | null;
  businessCatalog: Array<Record<string, unknown>>;
  workerProfile: Record<string, unknown> | null;
  posts: Array<Record<string, unknown>>;
  comments: Array<Record<string, unknown>>;
  networks: Array<Record<string, unknown>>;
  teams: Array<Record<string, unknown>>;
  productOrders: Array<Record<string, unknown>>;
  serviceOrders: Array<Record<string, unknown>>;
  myselfItems: Array<Record<string, unknown>>;
};

type MainTab =
  | "users"
  | "posts"
  | "comments"
  | "business_profiles"
  | "business_catalog_items"
  | "worker_profiles"
  | "networks"
  | "teams"
  | "product_orders"
  | "service_orders"
  | "direct_messages"
  | "reported_content"
  | "platform_settings";

type UserEditorTab =
  | "profile"
  | "business"
  | "work"
  | "settings"
  | "activity"
  | "raw"
  | "danger";

const DEFAULT_CREATE_USER = {
  email: "",
  password: "",
  display_name: "",
  username: "",
  account_type: "personal",
  contact_phone: "",
};

const DEFAULT_CATALOG_ITEM = {
  item_type: "product",
  title: "",
  subtitle: "",
  description: "",
  image_url: "",
};

export default function AdminDashboardPage() {
  const [authenticated, setAuthenticated] = useState<boolean | null>(null);
  const [passwordConfigured, setPasswordConfigured] = useState<boolean>(true);
  const [adminPassword, setAdminPassword] = useState("");
  const [authError, setAuthError] = useState("");
  const [authLoading, setAuthLoading] = useState(false);

  const [stats, setStats] = useState<AdminStats | null>(null);
  const [activeTab, setActiveTab] = useState<MainTab>("users");
  const [searchQuery, setSearchQuery] = useState("");
  const [userFilter, setUserFilter] = useState("all");

  const [users, setUsers] = useState<UserSummary[]>([]);
  const [resourceRows, setResourceRows] = useState<
    Array<Record<string, unknown>>
  >([]);
  const [resourcePk, setResourcePk] = useState("id");
  const [loadingData, setLoadingData] = useState(false);

  const [banner, setBanner] = useState<{
    type: "ok" | "err";
    text: string;
  } | null>(null);

  // User 360 Inspector / Editor state
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [userDetail, setUserDetail] = useState<UserFullDetail | null>(null);
  const [userTab, setUserTab] = useState<UserEditorTab>("profile");
  const [saving, setSaving] = useState(false);

  const [authEmail, setAuthEmail] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [isBanned, setIsBanned] = useState(false);
  const [adminRoleVal, setAdminRoleVal] = useState("none");

  const [profileForm, setProfileForm] = useState<Record<string, unknown>>({});
  const [businessForm, setBusinessForm] = useState<Record<string, unknown>>({});
  const [businessExtraJson, setBusinessExtraJson] = useState("{}");
  const [workerForm, setWorkerForm] = useState<Record<string, unknown>>({});
  const [workerExtraJson, setWorkerExtraJson] = useState("{}");
  const [enrollmentApproved, setEnrollmentApproved] = useState(false);
  const [enrollmentImageUrl, setEnrollmentImageUrl] = useState("");
  const [enrollmentApprovedAt, setEnrollmentApprovedAt] = useState<string | null>(null);
  const [enrollmentUploading, setEnrollmentUploading] = useState(false);
  const [settingsForm, setSettingsForm] = useState<Record<string, unknown>>({});
  const [privacyForm, setPrivacyForm] = useState<Record<string, unknown>>({});

  const [rawProfileJson, setRawProfileJson] = useState("{}");
  const [rawBusinessJson, setRawBusinessJson] = useState("{}");
  const [rawWorkerJson, setRawWorkerJson] = useState("{}");

  const [newCatalogItem, setNewCatalogItem] = useState(DEFAULT_CATALOG_ITEM);
  const [deleteConfirmText, setDeleteConfirmText] = useState("");

  // Create User Modal
  const [showCreateUser, setShowCreateUser] = useState(false);
  const [requestsModalMode, setRequestsModalMode] = useState<"received" | "send" | null>(null);
  const [reqCounts, setReqCounts] = useState<{ received: number; pending: number; sent: number }>({
    received: 0,
    pending: 0,
    sent: 0,
  });
  const [createUserForm, setCreateUserForm] = useState(DEFAULT_CREATE_USER);

  // Generic Resource JSON Editor / Creator
  const [editingResource, setEditingResource] = useState<{
    mode: "edit" | "create";
    table: string;
    id: string;
    jsonText: string;
  } | null>(null);

  const notify = (type: "ok" | "err", text: string) => {
    setBanner({ type, text });
    setTimeout(() => {
      setBanner((prev) => (prev?.text === text ? null : prev));
    }, 6000);
  };

  useEffect(() => {
    fetch("/api/admin/auth")
      .then((r) => r.json())
      .then((d) => {
        setAuthenticated(Boolean(d.authenticated));
        setPasswordConfigured(d.configured !== false);
      })
      .catch(() => setAuthenticated(false));
  }, []);

  const loadOverview = useCallback(async () => {
    const res = await fetch("/api/admin/overview");
    if (res.ok) {
      const data = await res.json();
      setStats(data.stats);
    }
    try {
      const rr = await fetch("/api/admin/requests?box=received", { cache: "no-store" });
      if (rr.ok) {
        const rd = await rr.json();
        if (rd?.counts) setReqCounts(rd.counts);
      }
    } catch {}
  }, []);

  const loadMainData = useCallback(async () => {
    if (!authenticated) return;
    setLoadingData(true);
    try {
      if (activeTab === "users") {
        const params = new URLSearchParams();
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        if (userFilter) params.set("filter", userFilter);
        const res = await fetch(`/api/admin/users?${params.toString()}`);
        const data = await res.json();
        if (res.ok) setUsers(data.users || []);
        else notify("err", data.error || "Failed to load users");
      } else {
        const params = new URLSearchParams({ table: activeTab });
        if (searchQuery.trim()) params.set("q", searchQuery.trim());
        const res = await fetch(`/api/admin/resources?${params.toString()}`);
        const data = await res.json();
        if (res.ok) {
          setResourceRows(data.rows || []);
          setResourcePk(data.pk || "id");
        } else {
          notify("err", data.error || `Failed to load ${activeTab}`);
        }
      }
    } finally {
      setLoadingData(false);
    }
  }, [authenticated, activeTab, searchQuery, userFilter]);

  useEffect(() => {
    if (authenticated) {
      // External data loads: both loaders only set state after their fetches
      // resolve (loadMainData also flips its loading flag synchronously so
      // the spinner shows immediately). The compiler lint cannot prove the
      // post-await updates, so suppress it here — with this justification —
      // rather than contorting the loaders.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      void Promise.all([loadOverview(), loadMainData()]);
    }
  }, [authenticated, loadOverview, loadMainData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthLoading(true);
    setAuthError("");
    try {
      const res = await fetch("/api/admin/auth", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: adminPassword }),
      });
      const data = await res.json();
      if (!res.ok) {
        setAuthError(data.error || "Invalid password");
      } else {
        setAuthenticated(true);
        setAdminPassword("");
      }
    } catch {
      setAuthError("Network error while signing in.");
    } finally {
      setAuthLoading(false);
    }
  };

  const handleLogout = async () => {
    await fetch("/api/admin/auth", { method: "DELETE" });
    setAuthenticated(false);
  };

  const openUserInspector = async (
    userId: string,
    initialTab: UserEditorTab = "profile"
  ) => {
    setSelectedUserId(userId);
    setUserDetail(null);
    setUserTab(initialTab);
    setDeleteConfirmText("");
    setNewPassword("");
    setNewCatalogItem(DEFAULT_CATALOG_ITEM);

    const res = await fetch(`/api/admin/users/${userId}`);
    const data: UserFullDetail & { error?: string } = await res.json();
    if (!res.ok) {
      notify("err", data.error || "Failed to load user details");
      setSelectedUserId(null);
      return;
    }

    setUserDetail(data);
    const prof = data.profile || { id: userId, account_type: "personal" };
    const biz = data.businessProfile || {};
    const work = data.workerProfile || {};
    const setObj = data.settings || {};
    const privObj = data.privacySettings || {};

    const authObj = data.authUser as Record<string, unknown> | null;
    const bannedUntil = authObj?.banned_until
      ? String(authObj.banned_until)
      : null;

    setAuthEmail(String(authObj?.email || prof.contact_email || ""));
    setIsBanned(Boolean(bannedUntil && new Date(bannedUntil).getTime() > new Date().getTime()));
    setAdminRoleVal(
      data.adminRole && data.adminRole.is_active
        ? String(data.adminRole.role || "none")
        : "none"
    );

    setProfileForm(prof);
    setBusinessForm(biz);
    setBusinessExtraJson(
      JSON.stringify(
        {
          listings: biz.listings ?? [],
          delivery_places: biz.delivery_places ?? [],
          social_links: biz.social_links ?? [],
            staff_roles: biz.staff_roles ?? [],
        },
        null,
        2
      )
    );
    setWorkerForm(work);
    const workSectionsObj =
      work.sections && typeof work.sections === "object" && !Array.isArray(work.sections)
        ? (work.sections as Record<string, unknown>)
        : {};
    const letterObj =
      workSectionsObj.enrollmentLetter &&
      typeof workSectionsObj.enrollmentLetter === "object" &&
      !Array.isArray(workSectionsObj.enrollmentLetter)
        ? (workSectionsObj.enrollmentLetter as Record<string, unknown>)
        : {};
    setEnrollmentApproved(letterObj.approved === true);
    setEnrollmentImageUrl(String(letterObj.imageUrl ?? ""));
    setEnrollmentApprovedAt(letterObj.approvedAt ? String(letterObj.approvedAt) : null);
    setWorkerExtraJson(
      JSON.stringify(
        {
          skills: work.skills ?? [],
          sections: workSectionsObj,
        },
        null,
        2
      )
    );
    setSettingsForm(setObj);
    setPrivacyForm(privObj);

    setRawProfileJson(JSON.stringify(prof, null, 2));
    setRawBusinessJson(JSON.stringify(biz, null, 2));
    setRawWorkerJson(JSON.stringify(work, null, 2));
  };

  const handleSaveUserChanges = async () => {
    if (!selectedUserId) return;
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        auth: {
          email: authEmail,
          password: newPassword || undefined,
          ban: isBanned,
        },
        adminRole: adminRoleVal,
      };

      if (userTab === "raw") {
        payload.profile = JSON.parse(rawProfileJson);
        const parsedBiz = JSON.parse(rawBusinessJson);
        const parsedWork = JSON.parse(rawWorkerJson);
        if (parsedBiz && Object.keys(parsedBiz).length > 0) {
          payload.businessProfile = parsedBiz;
        }
        if (parsedWork && Object.keys(parsedWork).length > 0) {
          payload.workerProfile = parsedWork;
        }
      } else {
        payload.profile = profileForm;
        if (userTab === "settings") {
          payload.settings = settingsForm;
          payload.privacySettings = privacyForm;
        }
        if (
          userTab === "business" ||
          (userDetail?.businessProfile && Object.keys(businessForm).length > 0)
        ) {
          const parsedBizExtra = JSON.parse(businessExtraJson || "{}");
          const mergedBiz = { ...businessForm, ...parsedBizExtra };
          const hasAnyBizValue = Object.entries(mergedBiz).some(
            ([k, v]) =>
              k !== "user_id" &&
              v !== "" &&
              v !== null &&
              v !== undefined &&
              !(Array.isArray(v) && v.length === 0)
          );
          if (userDetail?.businessProfile || hasAnyBizValue) {
            payload.businessProfile = mergedBiz;
          }
        }
        if (
          userTab === "work" ||
          (userDetail?.workerProfile && Object.keys(workerForm).length > 0)
        ) {
          const parsedWorkExtra = JSON.parse(workerExtraJson || "{}");
          const mergedSections =
            parsedWorkExtra.sections &&
            typeof parsedWorkExtra.sections === "object" &&
            !Array.isArray(parsedWorkExtra.sections)
              ? { ...(parsedWorkExtra.sections as Record<string, unknown>) }
              : {};
          mergedSections.enrollmentLetter = {
            approved: enrollmentApproved,
            imageUrl: enrollmentImageUrl.trim(),
            approvedAt: enrollmentApproved
              ? enrollmentApprovedAt || new Date().toISOString()
              : null,
          };
          const mergedWork = {
            ...workerForm,
            ...parsedWorkExtra,
            sections: mergedSections,
          };
          const hasAnyWorkValue = Object.entries(mergedWork).some(
            ([k, v]) =>
              k !== "user_id" &&
              v !== "" &&
              v !== null &&
              v !== undefined &&
              !(Array.isArray(v) && v.length === 0) &&
              !(
                typeof v === "object" &&
                !Array.isArray(v) &&
                Object.keys(v as object).length === 0
              )
          );
          if (userDetail?.workerProfile || hasAnyWorkValue) {
            payload.workerProfile = mergedWork;
          }
        }
      }

      const res = await fetch(`/api/admin/users/${selectedUserId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to save changes");
      } else {
        notify("ok", "All changes saved directly to database.");
        await openUserInspector(selectedUserId, userTab);
        await loadMainData();
        await loadOverview();
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error ? err.message : "Invalid JSON or save error"
      );
    } finally {
      setSaving(false);
    }
  };

  const handleEnrollmentImageUpload = async (file: File | null) => {
    if (!file || !selectedUserId) return;
    setEnrollmentUploading(true);
    try {
      const fd = new FormData();
      fd.append("file", file);
      fd.append("user_id", selectedUserId);
      const res = await fetch("/api/admin/upload", {
        method: "POST",
        body: fd,
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || !data?.success || !data?.data?.url) {
        notify("err", data?.error || "Failed to upload enrollment letter image");
      } else {
        const uploadedUrl = String(data.data.url);
        setEnrollmentImageUrl(uploadedUrl);
        setWorkerExtraJson((prev) => {
          try {
            const parsed = JSON.parse(prev || "{}");
            const sec =
              parsed.sections &&
              typeof parsed.sections === "object" &&
              !Array.isArray(parsed.sections)
                ? { ...(parsed.sections as Record<string, unknown>) }
                : {};
            sec.enrollmentLetter = {
              approved: enrollmentApproved,
              imageUrl: uploadedUrl,
              approvedAt: enrollmentApproved
                ? enrollmentApprovedAt || new Date().toISOString()
                : null,
            };
            return JSON.stringify({ ...parsed, sections: sec }, null, 2);
          } catch {
            return prev;
          }
        });
        notify(
          "ok",
          `Image uploaded (${data.data.provider === "imgbb" ? "ImgBB" : "Storage"}). Click Save All Changes to apply.`
        );
      }
    } catch (err) {
      notify(
        "err",
        err instanceof Error ? err.message : "Failed to upload image"
      );
    } finally {
      setEnrollmentUploading(false);
    }
  };

  const handleDeleteSubProfile = async (which: "business" | "work") => {
    if (!selectedUserId) return;
    const label =
      which === "business"
        ? "business profile AND all its catalog items"
        : "work profile";
    if (!confirm(`Permanently delete this user's ${label}?`)) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${selectedUserId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          which === "business"
            ? { deleteBusinessProfile: true }
            : { deleteWorkerProfile: true }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Delete failed");
      } else {
        notify("ok", `Deleted user's ${label}.`);
        await openUserInspector(selectedUserId, userTab);
        await loadMainData();
        await loadOverview();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleAddUserCatalogItem = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedUserId || !newCatalogItem.title.trim()) return;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/resources", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          table: "business_catalog_items",
          record: {
            user_id: selectedUserId,
            item_type: newCatalogItem.item_type,
            title: newCatalogItem.title.trim(),
            subtitle: newCatalogItem.subtitle.trim(),
            description: newCatalogItem.description.trim(),
            image_url: newCatalogItem.image_url.trim() || null,
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to add catalog item");
      } else {
        notify("ok", "Catalog item added.");
        setNewCatalogItem(DEFAULT_CATALOG_ITEM);
        await openUserInspector(selectedUserId, "business");
        await loadOverview();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteFullAccount = async () => {
    if (!selectedUserId || deleteConfirmText !== "DELETE") return;
    setSaving(true);
    try {
      const res = await fetch(`/api/admin/users/${selectedUserId}`, {
        method: "DELETE",
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Full account deletion failed");
      } else {
        notify(
          "ok",
          `Account ${data.email || selectedUserId} permanently deleted across ${data.purgedTables || 0} table checks.`
        );
        setSelectedUserId(null);
        setUserDetail(null);
        await loadMainData();
        await loadOverview();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleCreateUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await fetch("/api/admin/users", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(createUserForm),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to create user");
      } else {
        notify("ok", "New user account created and verified.");
        setShowCreateUser(false);
        setCreateUserForm(DEFAULT_CREATE_USER);
        await loadMainData();
        await loadOverview();
      }
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteResource = async (table: string, pkVal: string) => {
    if (!confirm(`Permanently delete record "${pkVal}" from ${table}?`)) return;
    const res = await fetch(
      `/api/admin/resources?table=${encodeURIComponent(table)}&id=${encodeURIComponent(pkVal)}`,
      { method: "DELETE" }
    );
    const data = await res.json();
    if (!res.ok) {
      notify("err", data.error || "Delete failed");
    } else {
      notify("ok", `Deleted record from ${table}.`);
      if (selectedUserId) await openUserInspector(selectedUserId, userTab);
      await loadMainData();
      await loadOverview();
    }
  };

  const handleSaveResourceModal = async () => {
    if (!editingResource) return;
    try {
      const parsed = JSON.parse(editingResource.jsonText);
      const isCreate = editingResource.mode === "create";
      const res = await fetch("/api/admin/resources", {
        method: isCreate ? "POST" : "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(
          isCreate
            ? { table: editingResource.table, record: parsed }
            : {
                table: editingResource.table,
                id: editingResource.id,
                updates: parsed,
              }
        ),
      });
      const data = await res.json();
      if (!res.ok) {
        notify("err", data.error || "Failed to save record");
      } else {
        notify(
          "ok",
          isCreate
            ? `Created record in ${editingResource.table}.`
            : `Updated record in ${editingResource.table}.`
        );
        setEditingResource(null);
        if (selectedUserId) await openUserInspector(selectedUserId, userTab);
        await loadMainData();
        await loadOverview();
      }
    } catch {
      notify("err", "Invalid JSON syntax. Please check commas and quotes.");
    }
  };

  if (authenticated === null) {
    return (
      <div className="adm-shell adm-center-screen">
        <p className="adm-muted">Checking admin session...</p>
      </div>
    );
  }

  if (!authenticated) {
    return (
      <div className="adm-shell adm-center-screen">
        <form onSubmit={handleLogin} className="adm-login-card">
          <div className="adm-eyebrow">Infinity Control Center</div>
          <h1 className="adm-login-title">Admin Dashboard</h1>
          <p className="adm-muted" style={{ marginBottom: 18 }}>
            Enter your master admin password to manage all user accounts,
            profiles, businesses, work pages, posts, orders, and full account
            deletions.
          </p>

          {!passwordConfigured && (
            <div
              className="adm-banner adm-banner-err"
              style={{ margin: "0 0 14px" }}
            >
              ADMIN_DASHBOARD_PASSWORD is not set yet. Add it to your{" "}
              <code>.env.local</code> or Hostinger environment variables and
              restart the server.
            </div>
          )}

          {authError && (
            <div
              className="adm-banner adm-banner-err"
              style={{ margin: "0 0 14px" }}
            >
              {authError}
            </div>
          )}

          <div className="adm-field" style={{ marginBottom: 16 }}>
            <label>Master Admin Password</label>
            <input
              type="password"
              required
              className="adm-input"
              value={adminPassword}
              onChange={(e) => setAdminPassword(e.target.value)}
              placeholder="Enter ADMIN_DASHBOARD_PASSWORD"
              autoFocus
            />
          </div>

          <button
            type="submit"
            disabled={authLoading}
            className="adm-btn adm-btn-primary"
            style={{ width: "100%", padding: "11px 16px" }}
          >
            {authLoading ? "Verifying..." : "Unlock Admin Dashboard"}
          </button>
        </form>
      </div>
    );
  }

  const tabs: Array<{ id: MainTab; label: string; count?: number }> = [
    { id: "users", label: "Users & Accounts", count: stats?.users },
    { id: "posts", label: "Posts", count: stats?.posts },
    { id: "comments", label: "Comments", count: stats?.comments },
    { id: "business_profiles", label: "Businesses", count: stats?.businesses },
    {
      id: "business_catalog_items",
      label: "Catalog Items",
      count: stats?.catalogItems,
    },
    { id: "worker_profiles", label: "Work Profiles", count: stats?.workers },
    { id: "networks", label: "Networks", count: stats?.networks },
    { id: "teams", label: "Teams", count: stats?.teams },
    {
      id: "product_orders",
      label: "Product Orders",
      count: stats?.productOrders,
    },
    {
      id: "service_orders",
      label: "Service Orders",
      count: stats?.serviceOrders,
    },
    {
      id: "direct_messages",
      label: "Direct Messages",
      count: stats?.directMessages,
    },
    {
      id: "reported_content",
      label: "Reports",
      count: stats?.reportedContent,
    },
    {
      id: "platform_settings",
      label: "Platform Settings",
      count: stats?.platformSettings,
    },
  ];

  return (
    <div className="adm-shell">
      <header className="adm-header">
        <div className="adm-brand">
          <div className="adm-logo">∞</div>
          <div>
            <h1 className="adm-title">Infinity Master Admin Dashboard</h1>
            <p className="adm-subtitle">
              Edit any user&apos;s details directly • Manage every table • Full
              account deletion
            </p>
          </div>
        </div>
        <div className="adm-actions">
          <button
            onClick={() => setShowCreateUser(true)}
            className="adm-btn adm-btn-success"
          >
            + Create User
          </button>
          <button
            onClick={() => setRequestsModalMode("send")}
            className="adm-btn adm-btn-secondary"
          >
            Send Requests
          </button>
          <button
            onClick={() => setRequestsModalMode("received")}
            className="adm-btn adm-btn-secondary"
            style={{ position: "relative" }}
          >
            Received Requests{reqCounts.pending > 0 ? ` (${reqCounts.pending})` : ""}
          </button>
          <a
            href="/"
            target="_blank"
            rel="noreferrer"
            className="adm-btn adm-btn-secondary"
          >
            Open Website ↗
          </a>
          <button
            onClick={handleLogout}
            className="adm-btn adm-btn-secondary"
          >
            Logout
          </button>
        </div>
      </header>

      {banner && (
        <div
          className={`adm-banner ${
            banner.type === "ok" ? "adm-banner-ok" : "adm-banner-err"
          }`}
        >
          {banner.text}
        </div>
      )}

      <main className="adm-main">
        {/* Quick Overview Stat Cards */}
        {stats && (
          <div className="adm-stats-grid">
            {(
              [
                ["Users", stats.users, "users"],
                ["Businesses", stats.businesses, "business_profiles"],
                ["Catalog Items", stats.catalogItems, "business_catalog_items"],
                ["Work Profiles", stats.workers, "worker_profiles"],
                ["Posts", stats.posts, "posts"],
                ["Networks", stats.networks, "networks"],
                ["Product Orders", stats.productOrders, "product_orders"],
                ["Service Orders", stats.serviceOrders, "service_orders"],
              ] as Array<[string, number, MainTab]>
            ).map(([label, val, targetTab]) => (
              <div
                key={label}
                className="adm-stat-card"
                onClick={() => setActiveTab(targetTab)}
              >
                <div className="adm-stat-label">{label}</div>
                <div className="adm-stat-value">{val}</div>
              </div>
            ))}
          </div>
        )}

        {/* Navigation Tabs */}
        <div className="adm-tabs">
          {tabs.map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTab(t.id);
                setSearchQuery("");
              }}
              className={`adm-tab ${activeTab === t.id ? "active" : ""}`}
            >
              <span>{t.label}</span>
              {typeof t.count === "number" && (
                <span className="adm-tab-count">{t.count}</span>
              )}
            </button>
          ))}
        </div>

        {/* Search & Filter Toolbar */}
        <div className="adm-toolbar">
          <input
            type="text"
            className="adm-input adm-search-input"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              activeTab === "users"
                ? "Search users by name, @username, email, phone, business name, profession, or UUID..."
                : `Search inside ${activeTab}...`
            }
          />

          {activeTab === "users" && (
            <select
              className="adm-select adm-filter-select"
              value={userFilter}
              onChange={(e) => setUserFilter(e.target.value)}
            >
              <option value="all">All Accounts</option>
              <option value="personal">Personal Type</option>
              <option value="creator">Creator Type</option>
              <option value="business">Business Type</option>
              <option value="has_business">Has Business Profile</option>
              <option value="has_work">Has Work Profile</option>
              <option value="verified">Verified Only</option>
              <option value="banned">Banned / Suspended</option>
            </select>
          )}

          {activeTab !== "users" && (
            <button
              onClick={() =>
                setEditingResource({
                  mode: "create",
                  table: activeTab,
                  id: "",
                  jsonText: "{\n  \n}",
                })
              }
              className="adm-btn adm-btn-success"
            >
              + New Record
            </button>
          )}

          <button
            onClick={() => {
              loadOverview();
              loadMainData();
            }}
            className="adm-btn adm-btn-secondary"
          >
            Refresh
          </button>
        </div>

        {/* Data Table */}
        <div className="adm-card">
          {loadingData ? (
            <div className="adm-empty">Loading {activeTab}...</div>
          ) : activeTab === "users" ? (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Person / Account</th>
                    <th>Email & Contact</th>
                    <th>Profiles & Roles</th>
                    <th>Status</th>
                    <th style={{ textAlign: "right" }}>Direct Controls</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td>
                        <div style={{ fontWeight: 700, color: "#f8fafc" }}>
                          {u.display_name || "Unnamed User"}
                        </div>
                        <div className="adm-muted">
                          @{u.username || "no-username"} •{" "}
                          <span className="adm-mono">{u.id.slice(0, 8)}…</span>
                        </div>
                        {u.business_name && (
                          <div style={{ fontSize: 12, color: "#fcd34d" }}>
                            Biz: {u.business_name}
                          </div>
                        )}
                      </td>
                      <td>
                        <div>{u.email || "—"}</div>
                        <div className="adm-muted">
                          {u.contact_phone || "No phone"}
                          {u.location ? ` • ${u.location}` : ""}
                        </div>
                      </td>
                      <td>
                        <div className="adm-badges">
                          <span className="adm-badge adm-badge-slate">
                            {u.account_type || "personal"}
                          </span>
                          {u.has_business && (
                            <span className="adm-badge adm-badge-amber">
                              Business
                            </span>
                          )}
                          {u.has_work && (
                            <span className="adm-badge adm-badge-cyan">
                              Work
                            </span>
                          )}
                          {u.is_verified && (
                            <span className="adm-badge adm-badge-indigo">
                              Verified
                            </span>
                          )}
                          {u.admin_role && (
                            <span className="adm-badge adm-badge-indigo">
                              {u.admin_role}
                            </span>
                          )}
                        </div>
                      </td>
                      <td>
                        {u.is_banned ? (
                          <span className="adm-badge adm-badge-red">
                            Banned
                          </span>
                        ) : (
                          <span className="adm-badge adm-badge-green">
                            Active
                          </span>
                        )}
                      </td>
                      <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                        <button
                          onClick={() => openUserInspector(u.id, "profile")}
                          className="adm-btn adm-btn-primary adm-btn-sm"
                          style={{ marginRight: 6 }}
                        >
                          Edit Everything
                        </button>
                        <button
                          onClick={() => openUserInspector(u.id, "danger")}
                          className="adm-btn adm-btn-danger adm-btn-sm"
                        >
                          Delete Account
                        </button>
                      </td>
                    </tr>
                  ))}
                  {users.length === 0 && (
                    <tr>
                      <td colSpan={5} className="adm-empty">
                        No users found matching your search.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="adm-table-wrap">
              <table className="adm-table">
                <thead>
                  <tr>
                    <th>Primary Key ({resourcePk})</th>
                    <th>Record Data</th>
                    <th style={{ textAlign: "right" }}>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {resourceRows.map((row) => {
                    const pkVal = String(row[resourcePk] ?? "");
                    return (
                      <tr key={pkVal}>
                        <td className="adm-mono" style={{ fontSize: 12 }}>
                          {pkVal}
                        </td>
                        <td style={{ maxWidth: 680 }}>
                          <pre className="adm-pre">
                            {JSON.stringify(row, null, 2)}
                          </pre>
                        </td>
                        <td style={{ textAlign: "right", whiteSpace: "nowrap" }}>
                          <button
                            onClick={() =>
                              setEditingResource({
                                mode: "edit",
                                table: activeTab,
                                id: pkVal,
                                jsonText: JSON.stringify(row, null, 2),
                              })
                            }
                            className="adm-btn adm-btn-primary adm-btn-sm"
                            style={{ marginRight: 6 }}
                          >
                            Edit JSON
                          </button>
                          <button
                            onClick={() => handleDeleteResource(activeTab, pkVal)}
                            className="adm-btn adm-btn-danger adm-btn-sm"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    );
                  })}
                  {resourceRows.length === 0 && (
                    <tr>
                      <td colSpan={3} className="adm-empty">
                        No records found in {activeTab}.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>

      {/* 360° USER INSPECTOR, DIRECT EDITOR & FULL ACCOUNT DELETION MODAL */}
      {selectedUserId && (
        <div className="adm-modal-backdrop">
          <div className="adm-modal">
            <div className="adm-modal-header">
              <div>
                <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                  Full Account Control:{" "}
                  {String(profileForm.display_name || authEmail || selectedUserId)}
                </h2>
                <div className="adm-muted adm-mono" style={{ fontSize: 11 }}>
                  UUID: {selectedUserId}
                </div>
              </div>
              <button
                onClick={() => setSelectedUserId(null)}
                className="adm-btn adm-btn-secondary adm-btn-sm"
              >
                Close ✕
              </button>
            </div>

            {!userDetail ? (
              <div className="adm-empty">
                Loading complete account data across all tables...
              </div>
            ) : (
              <>
                <div className="adm-modal-subtabs">
                  {(
                    [
                      ["profile", "1. Profile & Auth"],
                      ["business", "2. Business & Catalog"],
                      ["work", "3. Work Profile"],
                      ["settings", "4. Settings & Privacy"],
                      ["activity", "5. Posts, Networks & Orders"],
                      ["raw", "6. Raw JSON"],
                      ["danger", "7. Delete Full Account"],
                    ] as Array<[UserEditorTab, string]>
                  ).map(([id, label]) => (
                    <button
                      key={id}
                      onClick={() => setUserTab(id)}
                      className={`adm-subtab ${id === "danger" ? "danger" : ""} ${
                        userTab === id ? "active" : ""
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                <div className="adm-modal-body">
                  {userTab === "profile" && (
                    <div className="adm-form-grid">
                      <div className="adm-field">
                        <label>Login Email (Auth)</label>
                        <input
                          type="email"
                          className="adm-input"
                          value={authEmail}
                          onChange={(e) => setAuthEmail(e.target.value)}
                        />
                      </div>
                      <div className="adm-field">
                        <label>
                          Reset Password (updates Auth + bcrypt credentials)
                        </label>
                        <input
                          type="text"
                          className="adm-input"
                          value={newPassword}
                          onChange={(e) => setNewPassword(e.target.value)}
                          placeholder="Leave blank to keep current password"
                        />
                      </div>

                      {(
                        [
                          ["display_name", "Display Name"],
                          ["username", "Username"],
                          ["location", "Location"],
                          ["website", "Website URL"],
                          ["contact_phone", "Contact Phone"],
                          ["contact_email", "Contact Email"],
                          ["contact_location", "Contact Location"],
                          ["avatar_url", "Profile Avatar URL"],
                          ["cover_url", "Cover / Banner URL"],
                        ] as Array<[string, string]>
                      ).map(([key, label]) => (
                        <div className="adm-field" key={key}>
                          <label>{label}</label>
                          <input
                            type="text"
                            className="adm-input"
                            value={String(profileForm[key] ?? "")}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                [key]: e.target.value,
                              }))
                            }
                          />
                        </div>
                      ))}

                      <div className="adm-field">
                        <label>Account Type</label>
                        <select
                          className="adm-select"
                          value={String(profileForm.account_type || "personal")}
                          onChange={(e) =>
                            setProfileForm((p) => ({
                              ...p,
                              account_type: e.target.value,
                            }))
                          }
                        >
                          <option value="personal">personal</option>
                          <option value="student">student</option>
                          <option value="creator">creator</option>
                          <option value="business">business</option>
                          <option value="government">government</option>
                  <option value="company">company</option>
                          <option value="company">company</option>
                        </select>
                      </div>

                      <div className="adm-field">
                        <label>Verification Tier</label>
                        <select
                          className="adm-select"
                          value={String(profileForm.verification_tier || "none")}
                          onChange={(e) =>
                            setProfileForm((p) => ({
                              ...p,
                              verification_tier: e.target.value,
                            }))
                          }
                        >
                          <option value="none">none</option>
                          <option value="verified">verified</option>
                          <option value="official">official</option>
                        </select>
                      </div>

                      <div className="adm-field">
                        <label>Admin Role (admin_roles table)</label>
                        <select
                          className="adm-select"
                          value={adminRoleVal}
                          onChange={(e) => setAdminRoleVal(e.target.value)}
                        >
                          <option value="none">None (Regular User)</option>
                          <option value="support">support</option>
                          <option value="moderator">moderator</option>
                          <option value="admin">admin</option>
                          <option value="super_admin">super_admin</option>
                        </select>
                      </div>

                      <div className="adm-field adm-col-span-2">
                        <label>Bio</label>
                        <textarea
                          rows={3}
                          className="adm-textarea"
                          value={String(profileForm.bio ?? "")}
                          onChange={(e) =>
                            setProfileForm((p) => ({
                              ...p,
                              bio: e.target.value,
                            }))
                          }
                        />
                      </div>

                      <div className="adm-col-span-2 adm-checkbox-row">
                        <label className="adm-checkbox-label">
                          <input
                            type="checkbox"
                            checked={Boolean(profileForm.is_verified)}
                            onChange={(e) =>
                              setProfileForm((p) => ({
                                ...p,
                                is_verified: e.target.checked,
                              }))
                            }
                          />
                          <span>Verified Badge (is_verified)</span>
                        </label>

                        <label
                          className="adm-checkbox-label"
                          style={{ color: "#fca5a5" }}
                        >
                          <input
                            type="checkbox"
                            checked={isBanned}
                            onChange={(e) => setIsBanned(e.target.checked)}
                          />
                          <span>Ban / Suspend Account Login</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {userTab === "business" && (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 14,
                        }}
                      >
                        <h3 className="adm-section-title" style={{ margin: 0 }}>
                          Business Profile (business_profiles)
                        </h3>
                        {userDetail.businessProfile && (
                          <button
                            onClick={() => handleDeleteSubProfile("business")}
                            className="adm-btn adm-btn-danger adm-btn-sm"
                          >
                            Delete Business Profile & Catalog
                          </button>
                        )}
                      </div>

                      <div className="adm-form-grid">
                        {(
                          [
                            ["business_name", "Business Name"],
                            ["tagline", "Tagline"],
                            ["phone_number", "Business Phone"],
                            ["mail", "Business Email"],
                            ["location", "Business Location"],
                            ["working_hours_weekday", "Weekday Working Hours"],
                            ["working_hours_sunday", "Sunday Working Hours"],
                                    ["business_avatar", "Business Avatar URL"],
                            ["banner_url", "Business Banner URL"],
                          ] as Array<[string, string]>
                        ).map(([key, label]) => (
                          <div className="adm-field" key={key}>
                            <label>{label}</label>
                            <input
                              type="text"
                              className="adm-input"
                              value={String(businessForm[key] ?? "")}
                              onChange={(e) =>
                                setBusinessForm((p) => ({
                                  ...p,
                                  [key]: e.target.value,
                                }))
                              }
                            />
                          </div>
                        ))}

                        <div className="adm-field adm-col-span-2">
                          <label>About Business</label>
                          <textarea
                            rows={2}
                            className="adm-textarea"
                            value={String(businessForm.about_business ?? "")}
                            onChange={(e) =>
                              setBusinessForm((p) => ({
                                ...p,
                                about_business: e.target.value,
                              }))
                            }
                          />
                        </div>

                        <div className="adm-field adm-col-span-2">
                          <label>About Owner</label>
                          <textarea
                            rows={2}
                            className="adm-textarea"
                            value={String(businessForm.about_owner ?? "")}
                            onChange={(e) =>
                              setBusinessForm((p) => ({
                                ...p,
                                about_owner: e.target.value,
                              }))
                            }
                          />
                        </div>

                        <div className="adm-field adm-col-span-2">
                          <label>
                            JSON Fields (listings, delivery_places, social_links,
                            staff_roles)
                          </label>
                          <textarea
                            rows={6}
                            className="adm-textarea adm-textarea-mono"
                            value={businessExtraJson}
                            onChange={(e) => setBusinessExtraJson(e.target.value)}
                          />
                        </div>
                      </div>

                      <hr
                        style={{
                          border: 0,
                          borderTop: "1px solid #1e293b",
                          margin: "20px 0",
                        }}
                      />

                      <h3 className="adm-section-title">
                        Business Catalog Items ({userDetail.businessCatalog.length})
                      </h3>

                      <form
                        onSubmit={handleAddUserCatalogItem}
                        className="adm-form-grid"
                        style={{
                          background: "#090e1a",
                          border: "1px solid #1e293b",
                          borderRadius: 12,
                          padding: 14,
                          marginBottom: 14,
                        }}
                      >
                        <div className="adm-field">
                          <label>Item Type</label>
                          <select
                            className="adm-select"
                            value={newCatalogItem.item_type}
                            onChange={(e) =>
                              setNewCatalogItem((p) => ({
                                ...p,
                                item_type: e.target.value,
                              }))
                            }
                          >
                            <option value="product">product</option>
                            <option value="service">service</option>
                            <option value="vacancy">vacancy</option>
                          </select>
                        </div>
                        <div className="adm-field">
                          <label>Title</label>
                          <input
                            type="text"
                            required
                            className="adm-input"
                            placeholder="Product / Service / Vacancy title"
                            value={newCatalogItem.title}
                            onChange={(e) =>
                              setNewCatalogItem((p) => ({
                                ...p,
                                title: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="adm-field">
                          <label>Subtitle / Price</label>
                          <input
                            type="text"
                            className="adm-input"
                            placeholder="e.g. ₹250 or Full-time"
                            value={newCatalogItem.subtitle}
                            onChange={(e) =>
                              setNewCatalogItem((p) => ({
                                ...p,
                                subtitle: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="adm-field">
                          <label>Image URL</label>
                          <input
                            type="text"
                            className="adm-input"
                            placeholder="https://..."
                            value={newCatalogItem.image_url}
                            onChange={(e) =>
                              setNewCatalogItem((p) => ({
                                ...p,
                                image_url: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="adm-field adm-col-span-2">
                          <label>Description</label>
                          <input
                            type="text"
                            className="adm-input"
                            value={newCatalogItem.description}
                            onChange={(e) =>
                              setNewCatalogItem((p) => ({
                                ...p,
                                description: e.target.value,
                              }))
                            }
                          />
                        </div>
                        <div className="adm-col-span-2">
                          <button
                            type="submit"
                            disabled={saving}
                            className="adm-btn adm-btn-success adm-btn-sm"
                          >
                            + Add Catalog Item to This Business
                          </button>
                        </div>
                      </form>

                      <div style={{ maxHeight: 260, overflowY: "auto" }}>
                        {userDetail.businessCatalog.map((item) => {
                          const itemId = String(item.id);
                          return (
                            <div key={itemId} className="adm-item-row">
                              <div>
                                <span
                                  className="adm-badge adm-badge-amber"
                                  style={{ marginRight: 8 }}
                                >
                                  {String(item.item_type)}
                                </span>
                                <strong>{String(item.title)}</strong>
                                {item.subtitle ? (
                                  <span className="adm-muted">
                                    {" "}
                                    — {String(item.subtitle)}
                                  </span>
                                ) : null}
                              </div>
                              <div style={{ whiteSpace: "nowrap" }}>
                                <button
                                  onClick={() =>
                                    setEditingResource({
                                      mode: "edit",
                                      table: "business_catalog_items",
                                      id: itemId,
                                      jsonText: JSON.stringify(item, null, 2),
                                    })
                                  }
                                  className="adm-btn adm-btn-primary adm-btn-sm"
                                  style={{ marginRight: 6 }}
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() =>
                                    handleDeleteResource(
                                      "business_catalog_items",
                                      itemId
                                    )
                                  }
                                  className="adm-btn adm-btn-danger adm-btn-sm"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {userDetail.businessCatalog.length === 0 && (
                          <p className="adm-muted">
                            No catalog items for this user yet.
                          </p>
                        )}
                      </div>
                    </div>
                  )}

                  {userTab === "work" && (
                    <div>
                      <div
                        style={{
                          display: "flex",
                          justifyContent: "space-between",
                          alignItems: "center",
                          marginBottom: 14,
                        }}
                      >
                        <h3 className="adm-section-title" style={{ margin: 0 }}>
                          Work Profile (worker_profiles)
                        </h3>
                        {userDetail.workerProfile && (
                          <button
                            onClick={() => handleDeleteSubProfile("work")}
                            className="adm-btn adm-btn-danger adm-btn-sm"
                          >
                            Delete Work Profile
                          </button>
                        )}
                      </div>

                      <div className="adm-form-grid">
                        {(
                          [
                            ["name", "Worker Name"],
                            ["profession", "Profession"],
                            ["qualification", "Qualification"],
                            ["experience", "Experience"],
                            ["phone", "Work Phone"],
                            ["location", "Work Location"],
                            ["profile_image", "Profile Image URL"],
                            ["background_image", "Background Image URL"],
                            ["work_avatar", "Work Avatar URL"],
                          ] as Array<[string, string]>
                        ).map(([key, label]) => (
                          <div className="adm-field" key={key}>
                            <label>{label}</label>
                            <input
                              type="text"
                              className="adm-input"
                              value={String(workerForm[key] ?? "")}
                              onChange={(e) =>
                                setWorkerForm((p) => ({
                                  ...p,
                                  [key]: e.target.value,
                                }))
                              }
                            />
                          </div>
                        ))}

                        <div className="adm-col-span-2 adm-checkbox-row">
                          <label className="adm-checkbox-label">
                            <input
                              type="checkbox"
                              checked={workerForm.work_available !== false}
                              onChange={(e) =>
                                setWorkerForm((p) => ({
                                  ...p,
                                  work_available: e.target.checked,
                                }))
                              }
                            />
                            <span>Available for Work (work_available)</span>
                          </label>
                        </div>

                        <div
                          className="adm-field adm-col-span-2"
                          style={{
                            border: enrollmentApproved
                              ? "1px solid rgba(74, 222, 128, 0.45)"
                              : "1px solid rgba(251, 191, 36, 0.45)",
                            borderRadius: 10,
                            padding: 14,
                            background: enrollmentApproved
                              ? "rgba(22, 163, 74, 0.08)"
                              : "rgba(245, 158, 11, 0.08)",
                          }}
                        >
                          <div
                            style={{
                              display: "flex",
                              alignItems: "center",
                              justifyContent: "space-between",
                              gap: 10,
                              marginBottom: 10,
                              flexWrap: "wrap",
                            }}
                          >
                            <strong style={{ fontSize: 14 }}>
                              Official Enrollment Letter (Admin Approval &amp; ImgBB Upload)
                            </strong>
                            <span
                              style={{
                                fontSize: 12,
                                fontWeight: 700,
                                padding: "3px 9px",
                                borderRadius: 999,
                                background: enrollmentApproved
                                  ? "rgba(74, 222, 128, 0.16)"
                                  : "rgba(251, 191, 36, 0.16)",
                                color: enrollmentApproved ? "#4ade80" : "#fbbf24",
                                border: enrollmentApproved
                                  ? "1px solid rgba(74, 222, 128, 0.45)"
                                  : "1px solid rgba(251, 191, 36, 0.45)",
                              }}
                            >
                              {enrollmentApproved
                                ? "✓ Verified & Signed"
                                : "Wait for admin approvel"}
                            </span>
                          </div>

                          <label
                            className="adm-checkbox-label"
                            style={{ marginBottom: 12, display: "flex", alignItems: "center", gap: 8 }}
                          >
                            <input
                              type="checkbox"
                              checked={enrollmentApproved}
                              onChange={(e) => {
                                const nextApproved = e.target.checked;
                                setEnrollmentApproved(nextApproved);
                                if (nextApproved && !enrollmentApprovedAt) {
                                  setEnrollmentApprovedAt(new Date().toISOString());
                                }
                              }}
                            />
                            <span>
                              Approve Enrollment Letter (shows &quot;✓ Verified &amp; Signed&quot; &amp; lets worker view/download)
                            </span>
                          </label>

                          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                            <label style={{ fontSize: 12, opacity: 0.85 }}>
                              Upload Enrollment Letter Image (ImgBB)
                            </label>
                            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
                              <input
                                type="file"
                                accept="image/*"
                                disabled={enrollmentUploading}
                                onChange={(e) => {
                                  const f = e.target.files?.[0] ?? null;
                                  void handleEnrollmentImageUpload(f);
                                  e.target.value = "";
                                }}
                              />
                              {enrollmentUploading && (
                                <span style={{ fontSize: 12, color: "#38bdf8" }}>
                                  Uploading to ImgBB...
                                </span>
                              )}
                            </div>

                            <input
                              type="text"
                              className="adm-input"
                              placeholder="Uploaded ImgBB image URL (https://i.ibb.co/...)"
                              value={enrollmentImageUrl}
                              onChange={(e) => setEnrollmentImageUrl(e.target.value)}
                            />

                            {enrollmentImageUrl.trim() && (
                              <div
                                style={{
                                  display: "flex",
                                  alignItems: "center",
                                  gap: 12,
                                  marginTop: 4,
                                  flexWrap: "wrap",
                                }}
                              >
                                <img
                                  src={enrollmentImageUrl.trim()}
                                  alt="Enrollment Letter Preview"
                                  style={{
                                    maxWidth: 160,
                                    maxHeight: 110,
                                    objectFit: "contain",
                                    borderRadius: 6,
                                    border: "1px solid rgba(255,255,255,0.18)",
                                    background: "#0d0e11",
                                  }}
                                />
                                <div style={{ display: "flex", gap: 8 }}>
                                  <a
                                    href={enrollmentImageUrl.trim()}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="adm-btn adm-btn-sm"
                                  >
                                    Open Image
                                  </a>
                                  <button
                                    type="button"
                                    className="adm-btn adm-btn-danger adm-btn-sm"
                                    onClick={() => setEnrollmentImageUrl("")}
                                  >
                                    Remove Image
                                  </button>
                                </div>
                              </div>
                            )}
                          </div>
                        </div>

                        <div className="adm-field adm-col-span-2">
                          <label>Skills & Sections JSON</label>
                          <textarea
                            rows={6}
                            className="adm-textarea adm-textarea-mono"
                            value={workerExtraJson}
                            onChange={(e) => setWorkerExtraJson(e.target.value)}
                          />
                        </div>
                      </div>
                    </div>
                  )}

                  {userTab === "settings" && (
                    <div className="adm-form-grid">
                      <div className="adm-field">
                        <label>Theme (user_settings)</label>
                        <select
                          className="adm-select"
                          value={String(settingsForm.theme || "system")}
                          onChange={(e) =>
                            setSettingsForm((p) => ({
                              ...p,
                              theme: e.target.value,
                            }))
                          }
                        >
                          <option value="system">system</option>
                          <option value="light">light</option>
                          <option value="dark">dark</option>
                        </select>
                      </div>
                      <div className="adm-field">
                        <label>Allow Direct Messages</label>
                        <select
                          className="adm-select"
                          value={String(
                            settingsForm.allow_direct_messages || "followers"
                          )}
                          onChange={(e) =>
                            setSettingsForm((p) => ({
                              ...p,
                              allow_direct_messages: e.target.value,
                            }))
                          }
                        >
                          <option value="everyone">everyone</option>
                          <option value="followers">followers</option>
                          <option value="none">none</option>
                        </select>
                      </div>
                      <div className="adm-field">
                        <label>Account Visibility (user_privacy_settings)</label>
                        <select
                          className="adm-select"
                          value={String(
                            privacyForm.account_visibility || "public"
                          )}
                          onChange={(e) =>
                            setPrivacyForm((p) => ({
                              ...p,
                              account_visibility: e.target.value,
                            }))
                          }
                        >
                          <option value="public">public</option>
                          <option value="private">private</option>
                        </select>
                      </div>
                      <div className="adm-field">
                        <label>Show Posts To</label>
                        <select
                          className="adm-select"
                          value={String(privacyForm.show_posts_to || "everyone")}
                          onChange={(e) =>
                            setPrivacyForm((p) => ({
                              ...p,
                              show_posts_to: e.target.value,
                            }))
                          }
                        >
                          <option value="everyone">everyone</option>
                          <option value="followers">followers</option>
                          <option value="none">none</option>
                        </select>
                      </div>
                      <div className="adm-col-span-2 adm-checkbox-row">
                        <label className="adm-checkbox-label">
                          <input
                            type="checkbox"
                            checked={settingsForm.show_online_status !== false}
                            onChange={(e) =>
                              setSettingsForm((p) => ({
                                ...p,
                                show_online_status: e.target.checked,
                              }))
                            }
                          />
                          <span>Show Online Status</span>
                        </label>
                        <label className="adm-checkbox-label">
                          <input
                            type="checkbox"
                            checked={
                              privacyForm.index_profile_in_search !== false
                            }
                            onChange={(e) =>
                              setPrivacyForm((p) => ({
                                ...p,
                                index_profile_in_search: e.target.checked,
                              }))
                            }
                          />
                          <span>Index Profile in Search</span>
                        </label>
                      </div>
                    </div>
                  )}

                  {userTab === "activity" && (
                    <div>
                      <h3 className="adm-section-title">
                        Posts ({userDetail.posts.length})
                      </h3>
                      <div style={{ maxHeight: 220, overflowY: "auto", marginBottom: 18 }}>
                        {userDetail.posts.map((p) => {
                          const pid = String(p.id);
                          return (
                            <div key={pid} className="adm-item-row">
                              <div style={{ overflow: "hidden", textOverflow: "ellipsis" }}>
                                <span className="adm-badge adm-badge-slate" style={{ marginRight: 8 }}>
                                  {String(p.type || "text")}
                                </span>
                                {String(p.content || p.media_url || pid).slice(0, 110)}
                              </div>
                              <div style={{ whiteSpace: "nowrap" }}>
                                <button
                                  onClick={() =>
                                    setEditingResource({
                                      mode: "edit",
                                      table: "posts",
                                      id: pid,
                                      jsonText: JSON.stringify(p, null, 2),
                                    })
                                  }
                                  className="adm-btn adm-btn-primary adm-btn-sm"
                                  style={{ marginRight: 6 }}
                                >
                                  Edit
                                </button>
                                <button
                                  onClick={() => handleDeleteResource("posts", pid)}
                                  className="adm-btn adm-btn-danger adm-btn-sm"
                                >
                                  Delete
                                </button>
                              </div>
                            </div>
                          );
                        })}
                        {userDetail.posts.length === 0 && (
                          <p className="adm-muted">No posts by this user.</p>
                        )}
                      </div>

                      <div className="adm-form-grid">
                        <div className="adm-card" style={{ padding: 14 }}>
                          <div className="adm-section-title">Owned Entities</div>
                          <div className="adm-muted">
                            Networks: <strong>{userDetail.networks.length}</strong>
                            <br />
                            Teams: <strong>{userDetail.teams.length}</strong>
                            <br />
                            Comments: <strong>{userDetail.comments.length}</strong>
                            <br />
                            Myself Items: <strong>{userDetail.myselfItems.length}</strong>
                          </div>
                        </div>
                        <div className="adm-card" style={{ padding: 14 }}>
                          <div className="adm-section-title">Orders</div>
                          <div className="adm-muted">
                            Product Orders:{" "}
                            <strong>{userDetail.productOrders.length}</strong>
                            <br />
                            Service Orders:{" "}
                            <strong>{userDetail.serviceOrders.length}</strong>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}

                  {userTab === "raw" && (
                    <div>
                      <p className="adm-muted" style={{ marginTop: 0 }}>
                        Edit any raw column directly as JSON and click{" "}
                        <strong>Save All Changes</strong>.
                      </p>
                      <div className="adm-field" style={{ marginBottom: 14 }}>
                        <label>profiles row</label>
                        <textarea
                          rows={8}
                          className="adm-textarea adm-textarea-mono"
                          value={rawProfileJson}
                          onChange={(e) => setRawProfileJson(e.target.value)}
                        />
                      </div>
                      <div className="adm-field" style={{ marginBottom: 14 }}>
                        <label>business_profiles row</label>
                        <textarea
                          rows={7}
                          className="adm-textarea adm-textarea-mono"
                          value={rawBusinessJson}
                          onChange={(e) => setRawBusinessJson(e.target.value)}
                        />
                      </div>
                      <div className="adm-field">
                        <label>worker_profiles row</label>
                        <textarea
                          rows={7}
                          className="adm-textarea adm-textarea-mono"
                          value={rawWorkerJson}
                          onChange={(e) => setRawWorkerJson(e.target.value)}
                        />
                      </div>
                    </div>
                  )}

                  {userTab === "danger" && (
                    <div className="adm-danger-box">
                      <h3 style={{ margin: "0 0 8px", color: "#fca5a5" }}>
                        Permanently Delete Full Account
                      </h3>
                      <p style={{ fontSize: 13, color: "#fecaca", marginTop: 0 }}>
                        This permanently deletes{" "}
                        <strong>{authEmail || selectedUserId}</strong> from{" "}
                        <code>auth.users</code>, <code>profiles</code>,{" "}
                        <code>user_credentials</code>,{" "}
                        <code>business_profiles</code>,{" "}
                        <code>business_catalog_items</code>,{" "}
                        <code>worker_profiles</code>, <code>posts</code>,{" "}
                        <code>comments</code>, <code>likes</code>,{" "}
                        <code>networks</code>, <code>teams</code>,{" "}
                        <code>direct_messages</code>, <code>product_orders</code>,{" "}
                        <code>service_orders</code>, <code>myself_items</code>,
                        and all related tables. This cannot be undone.
                      </p>
                      <div
                        className="adm-field"
                        style={{ maxWidth: 280, marginBottom: 14 }}
                      >
                        <label style={{ color: "#fecaca" }}>
                          Type <strong>DELETE</strong> to confirm:
                        </label>
                        <input
                          type="text"
                          className="adm-input"
                          value={deleteConfirmText}
                          onChange={(e) => setDeleteConfirmText(e.target.value)}
                          placeholder="Type DELETE"
                        />
                      </div>
                      <button
                        onClick={handleDeleteFullAccount}
                        disabled={deleteConfirmText !== "DELETE" || saving}
                        className="adm-btn adm-btn-danger"
                      >
                        {saving
                          ? "Deleting Full Account..."
                          : "Permanently Delete Full Account"}
                      </button>
                    </div>
                  )}
                </div>

                {userTab !== "danger" && (
                  <div className="adm-modal-footer">
                    <button
                      onClick={() => setSelectedUserId(null)}
                      className="adm-btn adm-btn-secondary"
                    >
                      Cancel
                    </button>
                    <button
                      onClick={handleSaveUserChanges}
                      disabled={saving}
                      className="adm-btn adm-btn-primary"
                    >
                      {saving ? "Saving..." : "Save All Changes"}
                    </button>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* CREATE NEW USER MODAL */}
      {showCreateUser && (
        <div className="adm-modal-backdrop">
          <form onSubmit={handleCreateUser} className="adm-modal adm-modal-sm">
            <div className="adm-modal-header">
              <h2 style={{ margin: 0, fontSize: 17, fontWeight: 800 }}>
                Create New Account Directly
              </h2>
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="adm-btn adm-btn-secondary adm-btn-sm"
              >
                ✕
              </button>
            </div>
            <div className="adm-modal-body" style={{ display: "grid", gap: 12 }}>
              <div className="adm-field">
                <label>Email *</label>
                <input
                  type="email"
                  required
                  className="adm-input"
                  value={createUserForm.email}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({ ...p, email: e.target.value }))
                  }
                />
              </div>
              <div className="adm-field">
                <label>Password (min 6 chars) *</label>
                <input
                  type="text"
                  required
                  minLength={6}
                  className="adm-input"
                  value={createUserForm.password}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({
                      ...p,
                      password: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="adm-field">
                <label>Display Name</label>
                <input
                  type="text"
                  className="adm-input"
                  value={createUserForm.display_name}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({
                      ...p,
                      display_name: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="adm-field">
                <label>Username</label>
                <input
                  type="text"
                  className="adm-input"
                  value={createUserForm.username}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({
                      ...p,
                      username: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="adm-field">
                <label>Phone Number</label>
                <input
                  type="text"
                  className="adm-input"
                  value={createUserForm.contact_phone}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({
                      ...p,
                      contact_phone: e.target.value,
                    }))
                  }
                />
              </div>
              <div className="adm-field">
                <label>Account Type</label>
                <select
                  className="adm-select"
                  value={createUserForm.account_type}
                  onChange={(e) =>
                    setCreateUserForm((p) => ({
                      ...p,
                      account_type: e.target.value,
                    }))
                  }
                >
                  <option value="personal">personal</option>
                  <option value="student">student</option>
                  <option value="creator">creator</option>
                  <option value="business">business</option>
                  <option value="government">government</option>
                </select>
              </div>
            </div>
            <div className="adm-modal-footer">
              <button
                type="button"
                onClick={() => setShowCreateUser(false)}
                className="adm-btn adm-btn-secondary"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="adm-btn adm-btn-success"
              >
                {saving ? "Creating..." : "Create Account"}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* GENERIC RECORD JSON EDITOR / CREATOR MODAL */}
      {editingResource && (
        <div className="adm-modal-backdrop">
          <div className="adm-modal adm-modal-md">
            <div className="adm-modal-header">
              <h3 style={{ margin: 0, fontSize: 16, fontWeight: 800 }}>
                {editingResource.mode === "create"
                  ? `Create Record in ${editingResource.table}`
                  : `Edit ${editingResource.table} (${editingResource.id})`}
              </h3>
              <button
                onClick={() => setEditingResource(null)}
                className="adm-btn adm-btn-secondary adm-btn-sm"
              >
                ✕
              </button>
            </div>
            <div className="adm-modal-body">
              <textarea
                rows={16}
                className="adm-textarea adm-textarea-mono"
                value={editingResource.jsonText}
                onChange={(e) =>
                  setEditingResource((p) =>
                    p ? { ...p, jsonText: e.target.value } : null
                  )
                }
              />
            </div>
            <div className="adm-modal-footer">
              <button
                onClick={() => setEditingResource(null)}
                className="adm-btn adm-btn-secondary"
              >
                Cancel
              </button>
              <button
                onClick={handleSaveResourceModal}
                className="adm-btn adm-btn-primary"
              >
                {editingResource.mode === "create"
                  ? "Insert Record"
                  : "Save Record"}
              </button>
            </div>
          </div>
        </div>
      )}
      {requestsModalMode && (
        <AdminRequestsModal
          mode={requestsModalMode}
          users={users}
          onClose={() => setRequestsModalMode(null)}
          onModeChange={(m) => setRequestsModalMode(m)}
          onCountsChange={(c) => setReqCounts(c)}
          notify={notify}
        />
      )}
    </div>
  );
}
