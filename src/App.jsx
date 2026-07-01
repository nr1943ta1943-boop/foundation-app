import { useState, useEffect, useRef } from "react";
import { storage } from "./storage.js";

const DEFAULT_LABELS = {
  arrange: "手配する",
  complete: "完了にする",
  pendingBadge: "対応待ち",
  arrangedBadge: "手配済",
};

const ORDER_LABELS = {
  arrange: "発注する",
  complete: "納期確定",
  pendingBadge: "発注待ち",
  arrangedBadge: "発注済",
};

const SINGLE_STEP = { single: true, action: "OK", pendingBadge: "未確認" };

const PROCESS_TEMPLATE = [
  { id: 1, title: "お知らせ配布", subtitle: "STEP 01", description: "近隣へ工事開始のお知らせを配布し、事前の周知を行います。", icon: "📋", color: "#E8750A", labels: DEFAULT_LABELS },
  { id: 2, title: "解体", subtitle: "STEP 02", description: "既存の内装・設備を解体し、工事スペースを確保します。", icon: "🔨", color: "#4A7FA5", labels: DEFAULT_LABELS },
  { id: 3, title: "図面確定", subtitle: "STEP 03", description: "施工図面の内容を確認し、確定します。", icon: "📐", color: "#B08A3E", labels: SINGLE_STEP },
  { id: 4, title: "UB発注・納期", subtitle: "STEP 04", description: "ユニットバスを発注し、納期を確認・管理します。", icon: "📦", color: "#5B8AA6", labels: ORDER_LABELS },
  { id: 5, title: "建具発注・納期", subtitle: "STEP 05", description: "ドア・窓などの建具を発注し、納期を確認・管理します。", icon: "🚪", color: "#7A6A9E", labels: ORDER_LABELS },
  { id: 6, title: "コア抜き", subtitle: "STEP 06", description: "配管・配線を通すため、躯体にコア抜き（穿孔）を行います。", icon: "⚙️", color: "#6B8C5E", labels: DEFAULT_LABELS },
  { id: 7, title: "軽量天井組", subtitle: "STEP 07", description: "軽量鉄骨で天井の下地を組み立てます。", icon: "🏗️", color: "#8B5E3C", labels: DEFAULT_LABELS },
  { id: 8, title: "給排水設備工事", subtitle: "STEP 08", description: "給水・排水の配管を新設・接続します。", icon: "🚿", color: "#3E7CB1", labels: DEFAULT_LABELS },
  { id: 9, title: "電気工事", subtitle: "STEP 09", description: "配線・分電盤・スイッチ類の設置を行います。", icon: "⚡", color: "#D6A828", labels: DEFAULT_LABELS },
  { id: 10, title: "ガス工事", subtitle: "STEP 10", description: "ガス配管の接続・設置を行います。", icon: "🔥", color: "#C0562E", labels: DEFAULT_LABELS },
  { id: 11, title: "大工造作工事", subtitle: "STEP 11", description: "壁・床の下地や造作材の取り付けを行います。", icon: "🪚", color: "#7A5C3E", labels: DEFAULT_LABELS },
  { id: 12, title: "UB施工", subtitle: "STEP 12", description: "ユニットバスの据え付け・設置を行います。", icon: "🛁", color: "#5B8AA6", labels: DEFAULT_LABELS },
  { id: 13, title: "内装工事（クロス、床）", subtitle: "STEP 13", description: "壁紙（クロス）と床材の仕上げ施工を行います。", icon: "🎨", color: "#9C6B9E", labels: DEFAULT_LABELS },
  { id: 14, title: "キッチン工事", subtitle: "STEP 14", description: "キッチン本体の設置と接続工事を行います。", icon: "🍳", color: "#B5622E", labels: DEFAULT_LABELS },
  { id: 15, title: "設備工事", subtitle: "STEP 15", description: "空調・換気などの各種設備を設置します。", icon: "🔧", color: "#4E7A6A", labels: DEFAULT_LABELS },
  { id: 16, title: "電気仕上げ工事", subtitle: "STEP 16", description: "照明器具・コンセントカバーなどの最終仕上げを行います。", icon: "💡", color: "#D6A828", labels: DEFAULT_LABELS },
  { id: 17, title: "クリーニング", subtitle: "STEP 17", description: "工事後の清掃を行い、室内をきれいに整えます。", icon: "🧹", color: "#4A9B7F", labels: DEFAULT_LABELS },
  { id: 18, title: "網戸・ガラス工事", subtitle: "STEP 18", description: "網戸の取り付けとガラスの設置・調整を行います。", icon: "🪟", color: "#5A8FA8", labels: DEFAULT_LABELS },
  { id: 19, title: "塗装工事", subtitle: "STEP 19", description: "壁面・建具などの塗装仕上げを行います。", icon: "🖌️", color: "#A85A3E", labels: DEFAULT_LABELS },
  { id: 20, title: "検査確認", subtitle: "STEP 20", description: "施工箇所の最終検査・動作確認を行います。", icon: "✅", color: "#3E8F5C", labels: DEFAULT_LABELS },
  { id: 21, title: "引き渡し", subtitle: "STEP 21", description: "お客様への説明を行い、鍵・書類を引き渡します。", icon: "🔑", color: "#E8750A", labels: DEFAULT_LABELS },
];

const STATUS = {
  PENDING: "pending",
  ARRANGED: "arranged",
  DONE: "done",
};

const makeInitialStatuses = () => PROCESS_TEMPLATE.map(() => STATUS.PENDING);

const daysAgoISO = (days) => {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return d.toISOString();
};

// Only the first step's clock starts right away. Every later step's clock
// stays null (not counting) until the step before it is completed.
const makeInitialPendingSince = (firstStepOffsetDays) =>
  PROCESS_TEMPLATE.map((_, i) => (i === 0 ? daysAgoISO(firstStepOffsetDays) : null));

const INITIAL_SITES = [
  {
    id: 1,
    name: "山田様邸 新築工事",
    address: "〇〇市△△町1-2-3",
    assignee: "鈴木",
    statuses: makeInitialStatuses(),
    pendingSince: makeInitialPendingSince(6),
  },
  {
    id: 2,
    name: "佐藤様邸 新築工事",
    address: "〇〇市□□町4-5-6",
    assignee: "高橋",
    statuses: makeInitialStatuses(),
    pendingSince: makeInitialPendingSince(1),
  },
  {
    id: 3,
    name: "田中様邸 新築工事",
    address: "〇〇市××町7-8-9",
    assignee: "鈴木",
    statuses: makeInitialStatuses(),
    pendingSince: makeInitialPendingSince(0),
  },
];

const daysSince = (isoString) => {
  if (!isoString) return 0;
  const diff = Date.now() - new Date(isoString).getTime();
  return Math.max(0, Math.floor(diff / 86400000));
};

let toastSeq = 1;

const STORAGE_KEY = "sites";

export default function App() {
  const [sites, setSites] = useState(INITIAL_SITES);
  const [loaded, setLoaded] = useState(false);
  const [screen, setScreen] = useState("active"); // "active" | "completed"
  const [selectedId, setSelectedId] = useState(null);
  const [toasts, setToasts] = useState([]);

  const pushToast = (message, tone = "info") => {
    const id = toastSeq++;
    setToasts((prev) => [...prev, { id, message, tone }]);
    setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 3200);
  };

  const dismissToast = (id) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  };

  // Load saved data on first mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const result = await storage.get(STORAGE_KEY);
        if (!cancelled && result && result.value) {
          setSites(JSON.parse(result.value));
        }
      } catch (e) {
        // No saved data yet — keep the default sites.
      } finally {
        if (!cancelled) setLoaded(true);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  // Persist whenever sites change (after the initial load completes)
  useEffect(() => {
    if (!loaded) return;
    (async () => {
      try {
        await storage.set(STORAGE_KEY, JSON.stringify(sites));
      } catch (e) {
        pushToast("保存に失敗しました。もう一度お試しください。", "warn");
      }
    })();
  }, [sites, loaded]);

  const handleResetData = async () => {
    setSites(INITIAL_SITES);
    setSelectedId(null);
    setScreen("active");
    try {
      await storage.set(STORAGE_KEY, JSON.stringify(INITIAL_SITES));
    } catch (e) {
      // ignore
    }
    pushToast("データをリセットしました", "info");
  };

  const selectedSite = sites.find((s) => s.id === selectedId);

  const updateSiteStatuses = (siteId, newStatuses, newPendingSince) => {
    setSites((prev) =>
      prev.map((s) =>
        s.id === siteId
          ? { ...s, statuses: newStatuses, pendingSince: newPendingSince ?? s.pendingSince }
          : s
      )
    );
  };

  const updateSiteAssignee = (siteId, newAssignee) => {
    setSites((prev) =>
      prev.map((s) => (s.id === siteId ? { ...s, assignee: newAssignee } : s))
    );
  };

  const handleDeleteSite = (siteId) => {
    const site = sites.find((s) => s.id === siteId);
    setSites((prev) => prev.filter((s) => s.id !== siteId));
    setSelectedId(null);
    pushToast(`削除しました：${site?.name}`, "warn");
  };

  const handleAddSite = ({ name, address, assignee }) => {
    const newId = Date.now();
    const newSite = {
      id: newId,
      name,
      address,
      assignee,
      statuses: makeInitialStatuses(),
      pendingSince: makeInitialPendingSince(0),
    };
    setSites((prev) => [...prev, newSite]);
    pushToast(`工事を追加しました：${name}`, "success");
  };

  const isSiteDone = (site) =>
    site.statuses.filter((s) => s === STATUS.DONE).length === PROCESS_TEMPLATE.length;

  const activeSites = sites.filter((s) => !isSiteDone(s));
  const completedSites = sites.filter((s) => isSiteDone(s));

  if (!loaded) {
    return (
      <div style={styles.loadingScreen}>
        <p style={styles.loadingText}>読み込み中…</p>
      </div>
    );
  }

  return (
    <div style={{ position: "relative" }}>
      <ToastStack toasts={toasts} onDismiss={dismissToast} />
      {selectedSite ? (
        <SiteDetail
          site={selectedSite}
          onBack={() => setSelectedId(null)}
          onUpdateStatuses={(newStatuses, newPendingSince) =>
            updateSiteStatuses(selectedSite.id, newStatuses, newPendingSince)
          }
          onUpdateAssignee={(newAssignee) => updateSiteAssignee(selectedSite.id, newAssignee)}
          onDelete={() => handleDeleteSite(selectedSite.id)}
          onToast={pushToast}
        />
      ) : screen === "completed" ? (
        <CompletedList
          sites={completedSites}
          onSelect={setSelectedId}
          onBack={() => setScreen("active")}
        />
      ) : (
        <SiteList
          sites={activeSites}
          onSelect={setSelectedId}
          completedCount={completedSites.length}
          onShowCompleted={() => setScreen("completed")}
          onResetData={handleResetData}
          onAddSite={handleAddSite}
          onDeleteSite={handleDeleteSite}
        />
      )}
    </div>
  );
}

/* ---------------- Toast notifications ---------------- */

function ToastStack({ toasts, onDismiss }) {
  return (
    <div style={styles.toastStack}>
      {toasts.map((t) => (
        <ToastItem key={t.id} toast={t} onDismiss={() => onDismiss(t.id)} />
      ))}
    </div>
  );
}

function ToastItem({ toast, onDismiss }) {
  const [visible, setVisible] = useState(false);
  useEffect(() => {
    const raf = requestAnimationFrame(() => setVisible(true));
    return () => cancelAnimationFrame(raf);
  }, []);

  const toneStyles = {
    info: { border: "#4A7FA5", icon: "🔔" },
    success: { border: "#4CAF50", icon: "✓" },
    warn: { border: "#E8750A", icon: "⚠" },
  };
  const t = toneStyles[toast.tone] || toneStyles.info;

  return (
    <div
      onClick={onDismiss}
      style={{
        ...styles.toast,
        borderLeft: `4px solid ${t.border}`,
        opacity: visible ? 1 : 0,
        transform: visible ? "translateY(0)" : "translateY(-12px)",
      }}
    >
      <span style={styles.toastIcon}>{t.icon}</span>
      <span style={styles.toastMsg}>{toast.message}</span>
    </div>
  );
}

/* ---------------- Site list screen ---------------- */

function AddSiteModal({ onClose, onAdd }) {
  const [name, setName] = useState("");
  const [address, setAddress] = useState("");
  const [assignee, setAssignee] = useState("");

  const handleSubmit = (e) => {
    e.preventDefault();
    if (!name.trim()) return;
    onAdd({ name: name.trim(), address: address.trim(), assignee: assignee.trim() });
    onClose();
  };

  return (
    <div style={styles.modalOverlay} onClick={onClose}>
      <div style={styles.modalBox} onClick={(e) => e.stopPropagation()}>
        <h2 style={styles.modalTitle}>工事を追加</h2>
        <form onSubmit={handleSubmit}>
          <label style={styles.modalLabel}>工事名 *</label>
          <input
            autoFocus
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="例：山田様邸 リフォーム工事"
            style={styles.modalInput}
          />
          <label style={styles.modalLabel}>住所</label>
          <input
            type="text"
            value={address}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="例：〇〇市△△町1-2-3"
            style={styles.modalInput}
          />
          <label style={styles.modalLabel}>担当者</label>
          <input
            type="text"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
            placeholder="例：鈴木"
            style={styles.modalInput}
          />
          <div style={styles.modalBtnRow}>
            <button type="button" onClick={onClose} style={styles.modalCancelBtn}>キャンセル</button>
            <button type="submit" disabled={!name.trim()} style={{ ...styles.modalSubmitBtn, opacity: name.trim() ? 1 : 0.4 }}>追加する</button>
          </div>
        </form>
      </div>
    </div>
  );
}

function SiteList({ sites, onSelect, completedCount, onShowCompleted, onResetData, onAddSite, onDeleteSite }) {
  const [alertsOpen, setAlertsOpen] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const panelRef = useRef(null);

  // One alert per site: its earliest pending step whose clock has actually
  // started (i.e. not still waiting on the previous step to finish).
  const alerts = sites
    .map((site) => {
      const since = site.pendingSince || [];
      let idx = site.statuses.findIndex((s, i) => s === STATUS.PENDING && since[i]);
      if (idx === -1) idx = site.statuses.findIndex((s) => s === STATUS.PENDING);
      if (idx === -1) return null;
      const elapsed = daysSince(since[idx]);
      return { site, step: PROCESS_TEMPLATE[idx], elapsed };
    })
    .filter(Boolean);

  const totalPendingCount = alerts.reduce((sum, a) => {
    const site = a.site;
    return sum + site.statuses.filter((s) => s === STATUS.PENDING).length;
  }, 0);

  // Aggregate pending-step counts per assignee across all their active sites.
  const assigneeMap = {};
  sites.forEach((site) => {
    const name = site.assignee && site.assignee.trim() ? site.assignee.trim() : "未定";
    site.statuses.forEach((st, i) => {
      if (st !== STATUS.PENDING) return;
      const elapsed = daysSince((site.pendingSince || [])[i]);
      if (!assigneeMap[name]) assigneeMap[name] = { name, count: 0, maxDays: 0 };
      assigneeMap[name].count += 1;
      if (elapsed > assigneeMap[name].maxDays) assigneeMap[name].maxDays = elapsed;
    });
  });
  const assigneeStats = Object.values(assigneeMap).sort((a, b) => b.count - a.count);

  useEffect(() => {
    if (!alertsOpen) return;
    const handler = (e) => {
      if (panelRef.current && !panelRef.current.contains(e.target)) {
        setAlertsOpen(false);
      }
    };
    document.addEventListener("mousedown", handler);
    document.addEventListener("touchstart", handler);
    return () => {
      document.removeEventListener("mousedown", handler);
      document.removeEventListener("touchstart", handler);
    };
  }, [alertsOpen]);

  return (
    <div style={styles.root}>
      {addOpen && (
        <AddSiteModal onClose={() => setAddOpen(false)} onAdd={onAddSite} />
      )}
      <div style={styles.header}>
        <div style={styles.headerInner}>
          <div style={styles.headerTopRow}>
            <div>
              <p style={styles.eyebrow}>基礎工事管理</p>
              <h1 style={styles.title}>工事一覧</h1>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <button onClick={() => setAddOpen(true)} style={styles.addBtn}>＋ 新規追加</button>
            <div style={{ position: "relative" }} ref={panelRef}>
              <button
                onClick={() => setAlertsOpen((v) => !v)}
                style={styles.bellBtn}
                aria-label="通知"
              >
                🔔
                {totalPendingCount > 0 && (
                  <span style={styles.bellBadge}>{totalPendingCount}</span>
                )}
              </button>
              {alertsOpen && (
                <div style={styles.alertPanel}>
                  <p style={styles.alertPanelTitle}>担当者別 未対応件数</p>
                  {assigneeStats.length === 0 ? (
                    <p style={styles.alertPanelEmpty}>現在、対応が必要な工程はありません</p>
                  ) : (
                    assigneeStats.map((a) => (
                      <div key={a.name} style={styles.assigneeStatRow}>
                        <span style={styles.assigneeStatName}>👤 {a.name}</span>
                        <span style={styles.assigneeStatCount}>
                          {a.count}件
                          {a.maxDays > 0 && (
                            <span
                              style={
                                a.maxDays >= 7
                                  ? styles.assigneeStatDaysUrgent
                                  : a.maxDays >= 3
                                  ? styles.assigneeStatDaysWarn
                                  : styles.assigneeStatDays
                              }
                            >
                              {" "}
                              最長{a.maxDays}日
                            </span>
                          )}
                        </span>
                      </div>
                    ))
                  )}

                  <p style={{ ...styles.alertPanelTitle, marginTop: 14 }}>要対応の工事</p>
                  {alerts.length === 0 ? (
                    <p style={styles.alertPanelEmpty}>現在、対応が必要な工程はありません</p>
                  ) : (
                    alerts.map(({ site, step, elapsed }) => (
                      <div
                        key={site.id}
                        style={styles.alertPanelItem}
                        onClick={() => {
                          onSelect(site.id);
                          setAlertsOpen(false);
                        }}
                      >
                        <span style={styles.alertPanelIcon}>{step.icon}</span>
                        <div style={{ flex: 1 }}>
                          <p style={styles.alertPanelSite}>{site.name}</p>
                          <p style={styles.alertPanelStep}>
                            {step.title} が対応待ちです
                            {site.assignee ? `（担当：${site.assignee}）` : ""}
                          </p>
                        </div>
                        <span
                          style={
                            elapsed >= 7
                              ? styles.dayBadgeUrgent
                              : elapsed >= 3
                              ? styles.dayBadgeWarn
                              : styles.dayBadge
                          }
                        >
                          {elapsed}日
                        </span>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
            </div>
          </div>
          <p style={styles.barLabel}>{sites.length} 件の工事</p>
          <button onClick={onShowCompleted} style={styles.completedLinkBtn}>
            ✓ 完了物件を見る
            {completedCount > 0 && (
              <span style={styles.completedLinkCount}>{completedCount}</span>
            )}
          </button>
        </div>
      </div>

      <div style={styles.cardList}>
        {sites.length === 0 && (
          <p style={styles.emptyState}>進行中の工事はありません</p>
        )}
        {sites.map((site) => {
          const doneCount = site.statuses.filter((s) => s === STATUS.DONE).length;
          const allDone = doneCount === PROCESS_TEMPLATE.length;
          const currentStepIndex = site.statuses.findIndex(
            (s) => s === STATUS.PENDING || s === STATUS.ARRANGED
          );
          const currentStep =
            currentStepIndex >= 0 ? PROCESS_TEMPLATE[currentStepIndex] : null;
          const needsAction = currentStep && site.statuses[currentStepIndex] === STATUS.PENDING;
          const elapsed = needsAction ? daysSince((site.pendingSince || [])[currentStepIndex]) : 0;

          return (
            <div
              key={site.id}
              onClick={() => onSelect(site.id)}
              style={{
                ...styles.card,
                cursor: "pointer",
                borderLeft: `4px solid ${allDone ? "#4CAF50" : currentStep ? currentStep.color : "#555"}`,
              }}
            >
              <div style={styles.cardTop}>
                <div style={styles.cardLeft}>
                  <span style={styles.stepLabel}>{site.address}</span>
                  <div style={styles.cardTitle}>
                    <span style={styles.procTitle}>{site.name}</span>
                    {needsAction && <span style={styles.alertDot} />}
                    {site.assignee && (
                      <span style={styles.assigneeChip}>👤 {site.assignee}</span>
                    )}
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                  <button
                    onClick={(e) => { e.stopPropagation(); if (window.confirm(`「${site.name}」を削除しますか？`)) onDeleteSite(site.id); }}
                    style={styles.deleteIconBtn}
                    aria-label="削除"
                  >🗑</button>
                  <span style={styles.chevron}>›</span>
                </div>
              </div>

              <div style={styles.barTrack}>
                <div
                  style={{
                    ...styles.barFill,
                    width: `${(doneCount / PROCESS_TEMPLATE.length) * 100}%`,
                  }}
                />
              </div>
              <p style={styles.desc}>
                {allDone
                  ? "✓ 全工程完了"
                  : `${doneCount} / ${PROCESS_TEMPLATE.length} 完了・現在: ${currentStep.icon} ${currentStep.title}${needsAction ? `（対応待ち・${elapsed}日経過）` : ""}`}
              </p>
            </div>
          );
        })}
      </div>

      <p style={styles.footer}>基礎工程管理アプリ</p>
      <button onClick={onResetData} style={styles.resetLink}>データをリセット</button>
    </div>
  );
}

/* ---------------- Completed sites screen ---------------- */

function CompletedList({ sites, onSelect, onBack }) {
  return (
    <div style={styles.root}>
      <div style={styles.header}>
        <div style={styles.headerInner}>
          <button onClick={onBack} style={styles.backBtn}>← 工事一覧へ戻る</button>
          <p style={styles.eyebrow}>基礎工事管理</p>
          <h1 style={styles.title}>完了物件</h1>
          <p style={styles.barLabel}>{sites.length} 件の完了物件</p>
        </div>
      </div>

      <div style={styles.cardList}>
        {sites.length === 0 && (
          <p style={styles.emptyState}>まだ完了した工事はありません</p>
        )}
        {sites.map((site) => (
          <div
            key={site.id}
            onClick={() => onSelect(site.id)}
            style={{
              ...styles.card,
              cursor: "pointer",
              borderLeft: "4px solid #4CAF50",
            }}
          >
            <div style={styles.cardTop}>
              <div style={styles.cardLeft}>
                <span style={styles.stepLabel}>{site.address}</span>
                <div style={styles.cardTitle}>
                  <span style={styles.procTitle}>{site.name}</span>
                  {site.assignee && (
                    <span style={styles.assigneeChip}>👤 {site.assignee}</span>
                  )}
                </div>
              </div>
              <span style={styles.chevron}>›</span>
            </div>
            <p style={styles.desc}>✓ 全{PROCESS_TEMPLATE.length}工程完了</p>
          </div>
        ))}
      </div>

      <p style={styles.footer}>基礎工程管理アプリ</p>
    </div>
  );
}

/* ---------------- Site detail screen ---------------- */

function SiteDetail({ site, onBack, onUpdateStatuses, onUpdateAssignee, onDelete, onToast }) {
  const statuses = site.statuses;
  const pendingSince = site.pendingSince || [];

  const handleArrange = (index) => {
    if (statuses[index] !== STATUS.PENDING) return;
    const next = [...statuses];
    next[index] = STATUS.ARRANGED;
    onUpdateStatuses(next);
    const proc = PROCESS_TEMPLATE[index];
    onToast(`${proc.labels.arrange}にしました：${proc.title}`, "info");
  };

  const handleSingleConfirm = (index) => {
    if (statuses[index] !== STATUS.PENDING) return;
    const next = [...statuses];
    next[index] = STATUS.DONE;
    const nextPendingSince = [...pendingSince];
    const nextIndex = index + 1;
    if (nextIndex < PROCESS_TEMPLATE.length && next[nextIndex] === STATUS.PENDING) {
      nextPendingSince[nextIndex] = new Date().toISOString();
    }
    onUpdateStatuses(next, nextPendingSince);
    onToast(`完了：${PROCESS_TEMPLATE[index].title}`, "success");
  };

  const handleRevert = (index) => {
    if (statuses[index] !== STATUS.DONE) return;
    const proc = PROCESS_TEMPLATE[index];
    const next = [...statuses];
    const nextPendingSince = [...pendingSince];
    if (proc.labels.single) {
      next[index] = STATUS.PENDING;
      nextPendingSince[index] = new Date().toISOString();
    } else {
      next[index] = STATUS.ARRANGED;
    }
    // This step is no longer complete, so the next step's clock (which
    // started when this one finished) shouldn't be running anymore.
    const nextIndex = index + 1;
    if (nextIndex < PROCESS_TEMPLATE.length && next[nextIndex] === STATUS.PENDING) {
      nextPendingSince[nextIndex] = null;
    }
    onUpdateStatuses(next, nextPendingSince);
    onToast(`取り消しました：${proc.title}`, "warn");
  };

  const handleRevertArrange = (index) => {
    if (statuses[index] !== STATUS.ARRANGED) return;
    const proc = PROCESS_TEMPLATE[index];
    const next = [...statuses];
    next[index] = STATUS.PENDING;
    const nextPendingSince = [...pendingSince];
    nextPendingSince[index] = new Date().toISOString();
    onUpdateStatuses(next, nextPendingSince);
    onToast(`取り消しました：${proc.title}`, "warn");
  };

  const handleComplete = (index) => {
    if (statuses[index] !== STATUS.ARRANGED) return;
    const next = [...statuses];
    next[index] = STATUS.DONE;
    const nextPendingSince = [...pendingSince];
    const nextIndex = index + 1;
    if (nextIndex < PROCESS_TEMPLATE.length && next[nextIndex] === STATUS.PENDING) {
      nextPendingSince[nextIndex] = new Date().toISOString();
    }
    onUpdateStatuses(next, nextPendingSince);

    const isLast = index === PROCESS_TEMPLATE.length - 1;
    if (isLast) {
      onToast(`🏠 ${site.name} の全工程が完了しました！`, "success");
    } else {
      onToast(`完了：${PROCESS_TEMPLATE[index].title}`, "success");
    }
  };

  const doneCount = statuses.filter((s) => s === STATUS.DONE).length;
  const allDone = doneCount === PROCESS_TEMPLATE.length;

  return (
    <div style={styles.root}>
      {/* Header */}
      <div style={styles.header}>
        <div style={styles.headerInner}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <button onClick={onBack} style={styles.backBtn}>← 工事一覧へ戻る</button>
            <button
              onClick={() => { if (window.confirm(`「${site.name}」を削除しますか？`)) onDelete(); }}
              style={styles.deleteBtn}
            >🗑 削除</button>
          </div>
          <p style={styles.eyebrow}>{site.address}</p>
          <div style={styles.titleRow}>
            <h1 style={styles.title}>{site.name}</h1>
          </div>
          <div style={styles.assigneeRow}>
            <span style={styles.assigneeLabel}>👤 担当者</span>
            <input
              type="text"
              value={site.assignee}
              onChange={(e) => onUpdateAssignee(e.target.value)}
              placeholder="未定"
              style={styles.assigneeInput}
            />
          </div>
          {/* Progress bar */}
          <div style={styles.barTrack}>
            <div
              style={{
                ...styles.barFill,
                width: `${(doneCount / PROCESS_TEMPLATE.length) * 100}%`,
              }}
            />
          </div>
          <p style={styles.barLabel}>
            {allDone ? "✓ 全工程完了" : `${doneCount} / ${PROCESS_TEMPLATE.length} 完了`}
          </p>
        </div>
      </div>

      {/* Process Cards */}
      <div style={styles.cardList}>
        {PROCESS_TEMPLATE.map((proc, i) => {
          const status = statuses[i];
          const isDone = status === STATUS.DONE;
          const isArranged = status === STATUS.ARRANGED;
          const isPending = status === STATUS.PENDING;
          const labels = proc.labels;
          const started = isPending && Boolean(pendingSince[i]);
          const elapsed = started ? daysSince(pendingSince[i]) : 0;

          return (
            <div
              key={proc.id}
              onClick={isDone ? () => handleRevert(i) : undefined}
              style={{
                ...styles.card,
                borderLeft: `4px solid ${isDone ? "#4CAF50" : proc.color}`,
                cursor: isDone ? "pointer" : "default",
              }}
            >
              {/* Card top row */}
              <div style={styles.cardTop}>
                <div style={styles.cardLeft}>
                  <span style={styles.stepLabel}>{proc.subtitle}</span>
                  <div style={styles.cardTitle}>
                    <span style={styles.icon}>{proc.icon}</span>
                    <span style={styles.procTitle}>{proc.title}</span>
                    {started && <span style={styles.alertDot} />}
                  </div>
                </div>
                {/* Status badge */}
                <div style={styles.badgeStack}>
                  {isDone && <span style={styles.badgeDone}>完了</span>}
                  {isArranged && <span style={{ ...styles.badge, background: proc.color }}>{labels.arrangedBadge}</span>}
                  {isPending && <span style={styles.badgePending}>{labels.pendingBadge}</span>}
                  {started && (
                    <span style={elapsed >= 7 ? styles.dayBadgeUrgent : elapsed >= 3 ? styles.dayBadgeWarn : styles.dayBadge}>
                      {elapsed}日経過
                    </span>
                  )}
                  {isPending && !started && (
                    <span style={styles.dayBadgeWaiting}>前工程完了待ち</span>
                  )}
                </div>
              </div>

              <p style={styles.desc}>{proc.description}</p>

              {/* Action buttons */}
              {!isDone && labels.single && (
                <div style={styles.btnRow}>
                  <button
                    onClick={() => handleSingleConfirm(i)}
                    style={{
                      ...styles.btn,
                      background: proc.color,
                      color: "#fff",
                    }}
                  >
                    {labels.action}
                  </button>
                </div>
              )}

              {!isDone && !labels.single && (
                <div style={styles.btnRow}>
                  <button
                    onClick={() => handleArrange(i)}
                    disabled={!isPending}
                    style={{
                      ...styles.btn,
                      background: isPending ? proc.color : "#333",
                      color: "#fff",
                      opacity: isPending ? 1 : 0.4,
                      cursor: isPending ? "pointer" : "default",
                    }}
                  >
                    {labels.arrange}
                  </button>
                  <button
                    onClick={() => handleComplete(i)}
                    disabled={!isArranged}
                    style={{
                      ...styles.btn,
                      background: isArranged ? "#4CAF50" : "#333",
                      color: "#fff",
                      opacity: isArranged ? 1 : 0.4,
                      cursor: isArranged ? "pointer" : "default",
                    }}
                  >
                    {labels.complete}
                  </button>
                </div>
              )}

              {isArranged && (
                <button
                  onClick={() => handleRevertArrange(i)}
                  style={styles.revertLink}
                >
                  ↺ {labels.arrange}を取り消す
                </button>
              )}

              {isDone && (
                <p style={styles.doneNote}>✓ 完了しました（タップで取り消し）</p>
              )}
            </div>
          );
        })}
      </div>

      {allDone && (
        <div style={styles.allDone}>
          <span style={styles.allDoneEmoji}>🏠</span>
          <p style={styles.allDoneText}>全工程完了！</p>
          <p style={styles.allDoneSub}>お疲れ様でした。次のフェーズへ進んでください。</p>
        </div>
      )}

      <p style={styles.footer}>基礎工程管理アプリ</p>
    </div>
  );
}

const styles = {
  root: {
    minHeight: "100vh",
    background: "#141A22",
    color: "#E8E0D5",
    fontFamily: "'Helvetica Neue', Arial, 'Hiragino Kaku Gothic ProN', sans-serif",
    paddingBottom: 40,
  },
  header: {
    background: "linear-gradient(160deg, #1C2B3A 0%, #0F1922 100%)",
    borderBottom: "1px solid #2A3A4A",
    padding: "32px 24px 24px",
    marginBottom: 24,
  },
  headerInner: {
    maxWidth: 480,
    margin: "0 auto",
  },
  headerTopRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
  },
  eyebrow: {
    fontSize: 11,
    letterSpacing: "0.18em",
    color: "#7A9BB5",
    textTransform: "uppercase",
    margin: "0 0 8px",
    fontWeight: 600,
  },
  backBtn: {
    background: "none",
    border: "none",
    color: "#7A9BB5",
    fontSize: 13,
    fontWeight: 600,
    padding: 0,
    marginBottom: 16,
    cursor: "pointer",
    letterSpacing: "0.02em",
  },
  chevron: {
    fontSize: 24,
    color: "#4A5A6A",
    lineHeight: 1,
    marginLeft: 8,
  },
  titleRow: {
    display: "flex",
    alignItems: "center",
    gap: 10,
    flexWrap: "wrap",
  },
  title: {
    fontSize: 32,
    fontWeight: 800,
    letterSpacing: "0.06em",
    margin: "0 0 14px",
    lineHeight: 1.1,
    color: "#F0EAE0",
  },
  barTrack: {
    height: 6,
    background: "#2A3A4A",
    borderRadius: 3,
    overflow: "hidden",
    marginBottom: 8,
  },
  barFill: {
    height: "100%",
    background: "linear-gradient(90deg, #E8750A, #F4A340)",
    borderRadius: 3,
    transition: "width 0.5s ease",
  },
  barLabel: {
    fontSize: 12,
    color: "#7A9BB5",
    margin: 0,
    letterSpacing: "0.05em",
  },
  completedLinkBtn: {
    marginTop: 14,
    background: "#1C2B3A",
    border: "1px solid #2A3A4A",
    borderRadius: 10,
    color: "#8ED0A8",
    fontSize: 13,
    fontWeight: 700,
    padding: "10px 14px",
    cursor: "pointer",
    display: "inline-flex",
    alignItems: "center",
    gap: 8,
  },
  completedLinkCount: {
    background: "#1E3D20",
    color: "#4CAF50",
    fontSize: 11,
    fontWeight: 800,
    borderRadius: 20,
    padding: "1px 8px",
  },
  emptyState: {
    textAlign: "center",
    color: "#5A6A7A",
    fontSize: 13,
    padding: "32px 0",
  },
  loadingScreen: {
    minHeight: "100vh",
    background: "#141A22",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
  },
  loadingText: {
    color: "#7A9BB5",
    fontSize: 13,
    letterSpacing: "0.1em",
    fontFamily: "'Helvetica Neue', Arial, 'Hiragino Kaku Gothic ProN', sans-serif",
  },
  resetLink: {
    display: "block",
    margin: "12px auto 0",
    background: "none",
    border: "none",
    color: "#4A5A6A",
    fontSize: 11,
    letterSpacing: "0.05em",
    cursor: "pointer",
    textDecoration: "underline",
  },
  cardList: {
    padding: "0 16px",
    maxWidth: 480,
    margin: "0 auto",
    display: "flex",
    flexDirection: "column",
    gap: 14,
  },
  card: {
    background: "#1C2B3A",
    borderRadius: 12,
    padding: "18px 18px 16px",
    boxShadow: "0 2px 12px rgba(0,0,0,0.4)",
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    marginBottom: 8,
  },
  cardLeft: {
    flex: 1,
  },
  stepLabel: {
    fontSize: 10,
    letterSpacing: "0.15em",
    color: "#7A9BB5",
    fontWeight: 700,
    display: "block",
    marginBottom: 4,
  },
  cardTitle: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    flexWrap: "wrap",
  },
  icon: {
    fontSize: 18,
  },
  procTitle: {
    fontSize: 17,
    fontWeight: 700,
    color: "#F0EAE0",
    letterSpacing: "0.02em",
  },
  alertDot: {
    width: 8,
    height: 8,
    borderRadius: "50%",
    background: "#E8750A",
    display: "inline-block",
    boxShadow: "0 0 0 3px rgba(232,117,10,0.25)",
  },
  assigneeChip: {
    fontSize: 11,
    color: "#7A9BB5",
    background: "#141F2A",
    border: "1px solid #2A3A4A",
    borderRadius: 20,
    padding: "2px 9px",
    fontWeight: 600,
  },
  badge: {
    display: "inline-block",
    padding: "3px 10px",
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: "0.05em",
  },
  badgeDone: {
    display: "inline-block",
    padding: "3px 10px",
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
    background: "#1E3D20",
    color: "#4CAF50",
  },
  badgePending: {
    display: "inline-block",
    padding: "3px 10px",
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
    background: "#2A3A4A",
    color: "#7A9BB5",
  },
  badgeStack: {
    display: "flex",
    flexDirection: "column",
    alignItems: "flex-end",
    gap: 5,
  },
  dayBadge: {
    fontSize: 10,
    fontWeight: 700,
    color: "#7A9BB5",
    letterSpacing: "0.02em",
  },
  dayBadgeWarn: {
    fontSize: 10,
    fontWeight: 800,
    color: "#E8A93A",
    letterSpacing: "0.02em",
  },
  dayBadgeUrgent: {
    fontSize: 10,
    fontWeight: 800,
    color: "#E85A3E",
    letterSpacing: "0.02em",
  },
  dayBadgeWaiting: {
    fontSize: 10,
    fontWeight: 600,
    color: "#4A5A6A",
    letterSpacing: "0.02em",
  },
  desc: {
    fontSize: 13,
    color: "#8A9BAB",
    margin: "0 0 14px",
    lineHeight: 1.6,
  },
  assigneeRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    background: "#0F1922",
    border: "1px solid #2A3A4A",
    borderRadius: 8,
    padding: "9px 12px",
    marginBottom: 16,
    maxWidth: 260,
  },
  assigneeLabel: {
    fontSize: 12,
    color: "#7A9BB5",
    fontWeight: 700,
    flexShrink: 0,
    letterSpacing: "0.02em",
  },
  assigneeInput: {
    flex: 1,
    background: "transparent",
    border: "none",
    color: "#F0EAE0",
    fontSize: 14,
    fontWeight: 700,
    outline: "none",
    padding: "2px 4px",
    minWidth: 0,
  },
  btnRow: {
    display: "flex",
    gap: 10,
  },
  btn: {
    flex: 1,
    padding: "11px 0",
    border: "none",
    borderRadius: 8,
    fontSize: 14,
    fontWeight: 700,
    letterSpacing: "0.04em",
    transition: "transform 0.1s, box-shadow 0.1s",
  },
  doneNote: {
    fontSize: 12,
    color: "#4CAF50",
    margin: 0,
    fontWeight: 600,
  },
  revertLink: {
    background: "none",
    border: "none",
    color: "#7A9BB5",
    fontSize: 12,
    fontWeight: 600,
    padding: "8px 0 0",
    margin: 0,
    cursor: "pointer",
    letterSpacing: "0.02em",
  },
  allDone: {
    maxWidth: 480,
    margin: "24px auto 0",
    padding: "28px 24px",
    background: "#1A2E1A",
    borderRadius: 14,
    border: "1px solid #2E5A2E",
    textAlign: "center",
    marginLeft: 16,
    marginRight: 16,
  },
  allDoneEmoji: {
    fontSize: 40,
    display: "block",
    marginBottom: 10,
  },
  allDoneText: {
    fontSize: 20,
    fontWeight: 800,
    color: "#4CAF50",
    margin: "0 0 6px",
  },
  allDoneSub: {
    fontSize: 13,
    color: "#5A8A5A",
    margin: 0,
  },
  footer: {
    textAlign: "center",
    fontSize: 11,
    color: "#3A5A6A",
    marginTop: 32,
    letterSpacing: "0.1em",
  },
  deleteBtn: {
    background: "none",
    border: "1px solid #4A2A2A",
    borderRadius: 8,
    color: "#E85A3E",
    fontSize: 12,
    fontWeight: 700,
    padding: "6px 12px",
    cursor: "pointer",
    letterSpacing: "0.02em",
  },
  deleteIconBtn: {
    background: "none",
    border: "none",
    fontSize: 16,
    cursor: "pointer",
    padding: "4px",
    lineHeight: 1,
    opacity: 0.6,
  },
  addBtn: {
    background: "#E8750A",
    border: "none",
    borderRadius: 10,
    color: "#fff",
    fontSize: 13,
    fontWeight: 700,
    padding: "10px 14px",
    cursor: "pointer",
    letterSpacing: "0.04em",
    whiteSpace: "nowrap",
  },
  modalOverlay: {
    position: "fixed",
    inset: 0,
    background: "rgba(0,0,0,0.65)",
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    zIndex: 200,
    padding: "0 16px",
  },
  modalBox: {
    background: "#1C2B3A",
    border: "1px solid #2A3A4A",
    borderRadius: 16,
    padding: "28px 24px 24px",
    width: "100%",
    maxWidth: 420,
    boxShadow: "0 12px 40px rgba(0,0,0,0.6)",
  },
  modalTitle: {
    fontSize: 20,
    fontWeight: 800,
    color: "#F0EAE0",
    margin: "0 0 20px",
    letterSpacing: "0.04em",
  },
  modalLabel: {
    display: "block",
    fontSize: 11,
    fontWeight: 700,
    color: "#7A9BB5",
    letterSpacing: "0.1em",
    marginBottom: 6,
    textTransform: "uppercase",
  },
  modalInput: {
    display: "block",
    width: "100%",
    boxSizing: "border-box",
    background: "#0F1922",
    border: "1px solid #2A3A4A",
    borderRadius: 8,
    color: "#F0EAE0",
    fontSize: 14,
    padding: "11px 12px",
    marginBottom: 16,
    outline: "none",
    fontFamily: "inherit",
  },
  modalBtnRow: {
    display: "flex",
    gap: 10,
    marginTop: 4,
  },
  modalCancelBtn: {
    flex: 1,
    padding: "12px 0",
    background: "#141A22",
    border: "1px solid #2A3A4A",
    borderRadius: 8,
    color: "#7A9BB5",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
  },
  modalSubmitBtn: {
    flex: 1,
    padding: "12px 0",
    background: "#E8750A",
    border: "none",
    borderRadius: 8,
    color: "#fff",
    fontSize: 14,
    fontWeight: 700,
    cursor: "pointer",
  },
  bellBtn: {
    position: "relative",
    background: "#1C2B3A",
    border: "1px solid #2A3A4A",
    borderRadius: 10,
    width: 42,
    height: 42,
    fontSize: 18,
    cursor: "pointer",
    flexShrink: 0,
  },
  bellBadge: {
    position: "absolute",
    top: -4,
    right: -4,
    background: "#E8750A",
    color: "#fff",
    fontSize: 10,
    fontWeight: 800,
    borderRadius: 10,
    minWidth: 17,
    height: 17,
    display: "flex",
    alignItems: "center",
    justifyContent: "center",
    padding: "0 3px",
    border: "2px solid #141A22",
  },
  alertPanel: {
    position: "absolute",
    top: 50,
    right: 0,
    width: 280,
    background: "#1C2B3A",
    border: "1px solid #2A3A4A",
    borderRadius: 12,
    boxShadow: "0 8px 24px rgba(0,0,0,0.5)",
    padding: 12,
    zIndex: 20,
  },
  alertPanelTitle: {
    fontSize: 12,
    fontWeight: 700,
    color: "#7A9BB5",
    letterSpacing: "0.05em",
    margin: "0 0 8px",
  },
  alertPanelEmpty: {
    fontSize: 12,
    color: "#5A6A7A",
    margin: "8px 0",
  },
  alertPanelItem: {
    display: "flex",
    alignItems: "flex-start",
    gap: 8,
    padding: "8px 4px",
    borderRadius: 8,
    cursor: "pointer",
  },
  alertPanelIcon: {
    fontSize: 16,
    marginTop: 1,
  },
  alertPanelSite: {
    fontSize: 12,
    fontWeight: 700,
    color: "#E8E0D5",
    margin: 0,
  },
  alertPanelStep: {
    fontSize: 11,
    color: "#8A9BAB",
    margin: "2px 0 0",
  },
  assigneeStatRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    padding: "6px 4px",
  },
  assigneeStatName: {
    fontSize: 12,
    fontWeight: 700,
    color: "#E8E0D5",
  },
  assigneeStatCount: {
    fontSize: 12,
    fontWeight: 700,
    color: "#7A9BB5",
  },
  assigneeStatDays: {
    fontSize: 10,
    fontWeight: 700,
    color: "#7A9BB5",
  },
  assigneeStatDaysWarn: {
    fontSize: 10,
    fontWeight: 800,
    color: "#E8A93A",
  },
  assigneeStatDaysUrgent: {
    fontSize: 10,
    fontWeight: 800,
    color: "#E85A3E",
  },
  toastStack: {
    position: "fixed",
    top: 16,
    left: 0,
    right: 0,
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 8,
    zIndex: 100,
    pointerEvents: "none",
    padding: "0 16px",
  },
  toast: {
    pointerEvents: "auto",
    display: "flex",
    alignItems: "center",
    gap: 10,
    background: "#1C2B3A",
    border: "1px solid #2A3A4A",
    borderRadius: 10,
    padding: "12px 16px",
    boxShadow: "0 6px 20px rgba(0,0,0,0.5)",
    maxWidth: 420,
    width: "100%",
    cursor: "pointer",
    transition: "opacity 0.3s ease, transform 0.3s ease",
  },
  toastIcon: {
    fontSize: 16,
    flexShrink: 0,
  },
  toastMsg: {
    fontSize: 13,
    color: "#E8E0D5",
    fontWeight: 600,
    lineHeight: 1.4,
  },
};
