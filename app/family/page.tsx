"use client";

import React, { useEffect, useRef, useState } from "react";
import "./family.css";

const FAMILY_PASSWORD = "family";
const FAMILY_UNLOCK_KEY = "infinity_family_unlocked";
const HOUSE3_IDX = 2;

const MEMBERS = [
  { id: 0, color: "#f5c96b", caption: "తమ్మినేని వారి కుటుంబం" }, // Gold
  { id: 1, color: "#ff7aa2", caption: "With Love On Kutikuppala's 💞" }, // Rose
  { id: 2, color: "#5ce1e6", caption: "దుంపల వారిపై ప్రేమతో" }, // Cyan (2 parallel frames)
  { id: 3, color: "#a78bfa", caption: "With Love On Seepana's Family" }, // Violet
  { id: 4, color: "#34d399", caption: 'With Love On "Babai💞Pinni"' }, // Emerald
];

const STAR_EDGES: Array<[number, number]> = [
  [0, 2],
  [2, 4],
  [4, 1],
  [1, 3],
  [3, 0],
];

const PENT_EDGES: Array<[number, number]> = [
  [0, 1],
  [1, 2],
  [2, 3],
  [3, 4],
  [4, 0],
];

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace("#", "");
  const num = parseInt(clean, 16);
  const r = (num >> 16) & 255;
  const g = (num >> 8) & 255;
  const b = num & 255;
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function angleDist(a: number, b: number): number {
  const d = Math.abs(a - b) % (Math.PI * 2);
  return d > Math.PI ? Math.PI * 2 - d : d;
}

function createHouseSVG(m: { id: number; color: string }, idx: number): string {
  const c = m.color;
  const gradWall = `wall-${idx}`;
  const gradSide = `side-${idx}`;
  const gradDoor = `door-${idx}`;
  const gablePath = "M14 53.54 L46 24 L78 53.54";

  return `
    <svg class="house-svg" viewBox="0 0 100 100" aria-hidden="true">
      <defs>
        <linearGradient id="${gradWall}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="#172348" stop-opacity="0.96" />
          <stop offset="100%" stop-color="#070b1c" stop-opacity="0.98" />
        </linearGradient>
        <linearGradient id="${gradSide}" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="${c}" stop-opacity="0.28" />
          <stop offset="100%" stop-color="#050816" stop-opacity="0.94" />
        </linearGradient>
        <linearGradient id="${gradDoor}" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stop-color="${c}" stop-opacity="0.72" />
          <stop offset="100%" stop-color="${c}" stop-opacity="0.16" />
        </linearGradient>
      </defs>

      <ellipse cx="51" cy="84" rx="31" ry="5.5" fill="${c}" fill-opacity="0.18" />

      <path d="M60 25 L68 25 L68 44.3 L60 36.9 Z" fill="#0d1530" stroke="${c}" stroke-width="1.6" stroke-linejoin="round" />

      <polygon points="72,48 82,51 82,79 72,82" fill="url(#${gradSide})" stroke="${c}" stroke-width="1.6" stroke-linejoin="round" />
      <rect x="75" y="57.5" width="4.5" height="7" rx="1" fill="${c}" fill-opacity="0.65" />

      <path d="M20 48 L46 24 L72 48 L72 82 L20 82 Z" fill="url(#${gradWall})" stroke="${c}" stroke-width="2" stroke-linejoin="round" />

      <path d="M37 82 L37 64 A9 9 0 0 1 55 64 L55 82 Z" fill="url(#${gradDoor})" stroke="${c}" stroke-width="1.3" stroke-opacity="0.75" />

      <rect x="25" y="56.5" width="7.5" height="8.5" rx="1.4" fill="${c}" fill-opacity="0.45" stroke="${c}" stroke-width="1" />
      <line x1="28.75" y1="56.5" x2="28.75" y2="65" stroke="#080d20" stroke-width="0.9" />
      <line x1="25" y1="60.75" x2="32.5" y2="60.75" stroke="#080d20" stroke-width="0.9" />

      <rect x="59.5" y="56.5" width="7.5" height="8.5" rx="1.4" fill="${c}" fill-opacity="0.45" stroke="${c}" stroke-width="1" />
      <line x1="63.25" y1="56.5" x2="63.25" y2="65" stroke="#080d20" stroke-width="0.9" />
      <line x1="59.5" y1="60.75" x2="67" y2="60.75" stroke="#080d20" stroke-width="0.9" />

      <circle cx="46" cy="40" r="3.4" fill="#fff8dc" fill-opacity="0.9" />
      <circle cx="46" cy="40" r="5.4" fill="none" stroke="${c}" stroke-width="1" stroke-opacity="0.7" />

      <polygon points="46,24 56,27 88,56.54 78,53.54" fill="${c}" fill-opacity="0.3" stroke="${c}" stroke-width="1.5" stroke-linejoin="round" />

      <path d="${gablePath}" fill="none" stroke="${c}" stroke-width="4.8" stroke-linecap="round" stroke-linejoin="round" />
      <path d="${gablePath}" fill="none" stroke="#ffffff" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" stroke-opacity="0.95" />

      <circle cx="46" cy="24" r="2.6" fill="#ffffff" />
      <circle cx="46" cy="24" r="5.6" fill="${c}" fill-opacity="0.38" />

      <line x1="16" y1="82" x2="86" y2="82" stroke="${c}" stroke-width="2.2" stroke-linecap="round" />
    </svg>
  `;
}

function buildPhotoCanvasHTML(src: string, alt: string): string {
  if (src) {
    return `<img src="${src}" alt="${alt}" />`;
  }
  return `
    <div class="photo-placeholder">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="3" ry="3"></rect>
        <circle cx="8.5" cy="8.5" r="1.5"></circle>
        <polyline points="21 15 16 10 5 21"></polyline>
      </svg>
      <span class="photo-hint">Tap to add</span>
    </div>
  `;
}

export default function FamilyPage() {
  const [unlocked, setUnlocked] = useState(false);
  const [passwordInput, setPasswordInput] = useState("");
  const [passwordError, setPasswordError] = useState("");

  const stageRef = useRef<HTMLElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const photoFrameRef = useRef<HTMLDivElement | null>(null);
  const photoFrameBox1Ref = useRef<HTMLDivElement | null>(null);
  const photoFrameBox2Ref = useRef<HTMLDivElement | null>(null);
  const photoCanvas1Ref = useRef<HTMLDivElement | null>(null);
  const photoCanvas2Ref = useRef<HTMLDivElement | null>(null);
  const photoCaptionRef = useRef<HTMLDivElement | null>(null);
  const photoInputRef = useRef<HTMLInputElement | null>(null);
  const coreNodeRef = useRef<HTMLDivElement | null>(null);
  const nodesLayerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    document.title = "నా పంచ ప్రాణాలు";
    try {
      if (sessionStorage.getItem(FAMILY_UNLOCK_KEY) === "1") {
        setUnlocked(true);
      }
    } catch {}
  }, []);

  const handleUnlock = (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (passwordInput.trim().toLowerCase() === FAMILY_PASSWORD) {
      setPasswordError("");
      try {
        sessionStorage.setItem(FAMILY_UNLOCK_KEY, "1");
      } catch {}
      setUnlocked(true);
    } else {
      setPasswordError("Incorrect password. Family access only.");
    }
  };

  useEffect(() => {
    if (!unlocked) return;

    const stage = stageRef.current;
    const canvas = canvasRef.current;
    const photoFrame = photoFrameRef.current;
    const photoFrameBox1 = photoFrameBox1Ref.current;
    const photoFrameBox2 = photoFrameBox2Ref.current;
    const photoCanvas1 = photoCanvas1Ref.current;
    const photoCanvas2 = photoCanvas2Ref.current;
    const photoCaption = photoCaptionRef.current;
    const photoInput = photoInputRef.current;
    const coreNode = coreNodeRef.current;
    const nodesLayer = nodesLayerRef.current;
    if (
      !stage ||
      !canvas ||
      !photoFrame ||
      !photoFrameBox1 ||
      !photoFrameBox2 ||
      !photoCanvas1 ||
      !photoCanvas2 ||
      !photoCaption ||
      !photoInput ||
      !coreNode ||
      !nodesLayer
    ) {
      return;
    }

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    let disposed = false;
    const photos: string[] = ["", "", "", "", ""];
    let house3Extra = "";
    let activeIndex = -1;
    let hoveredIndex = -1;
    let topHouseIndex = -1;
    let activeSubIndex = 0;
    let time = 0;
    let baseRotation = 0;
    const pointer = { x: 0, y: 0, tx: 0, ty: 0 };
    let harmonyFlash = 0;
    let activeTimer: ReturnType<typeof setTimeout> | null = null;
    let pickingPhoto = false;
    let rafId = 0;

    let W = stage.clientWidth || 390;
    let H = stage.clientHeight || 844;
    let DPR = Math.min(window.devicePixelRatio || 1, 2);

    const resize = () => {
      W = stage.clientWidth || 390;
      H = stage.clientHeight || 844;
      DPR = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = Math.floor(W * DPR);
      canvas.height = Math.floor(H * DPR);
      canvas.style.width = `${W}px`;
      canvas.style.height = `${H}px`;
      ctx.setTransform(DPR, 0, 0, DPR, 0, 0);

      const houseSize = Math.max(44, Math.min(60, Math.min(W, H) * 0.135));
      stage.style.setProperty("--house-size", `${houseSize}px`);
    };

    window.addEventListener("resize", resize);
    const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(resize) : null;
    ro?.observe(stage);
    resize();

    const bgStars = Array.from({ length: 160 }, () => ({
      x: Math.random(),
      y: Math.random(),
      r: Math.random() * 1.35 + 0.25,
      depth: Math.random() * 0.65 + 0.2,
      phase: Math.random() * Math.PI * 2,
      speed: Math.random() * 0.018 + 0.006,
      hue: Math.random() > 0.72 ? "#fde68a" : Math.random() > 0.5 ? "#bae6fd" : "#ffffff",
    }));

    const shockwaves: Array<{ x: number; y: number; r: number; maxR: number; alpha: number; color: string }> = [];

    const spawnShockwave = (x: number, y: number, color: string, maxRadius = 170) => {
      shockwaves.push({ x, y, r: 10, maxR: maxRadius, alpha: 0.85, color });
    };

    const getGeometry = () => {
      const cx = W * 0.5 + pointer.x * 7;
      const cy = H * 0.675 + pointer.y * 5;
      const houseSize = parseFloat(getComputedStyle(stage).getPropertyValue("--house-size")) || 56;
      const maxRadiusByWidth = W * 0.5 - houseSize * 0.72;
      const maxRadiusByHeight = H * 0.215;
      const radius = Math.max(76, Math.min(maxRadiusByWidth, maxRadiusByHeight));
      const breath = 1 + Math.sin(time * 0.9) * 0.01;

      const verts: Array<{ x: number; y: number; angle: number }> = [];
      for (let i = 0; i < 5; i++) {
        const angle = -Math.PI / 2 - (i * Math.PI * 2) / 5 + baseRotation;
        verts.push({
          x: cx + Math.cos(angle) * radius * breath,
          y: cy + Math.sin(angle) * radius * breath,
          angle,
        });
      }
      return { cx, cy, radius: radius * breath, verts };
    };

    const renderPhotoFrame = (idx: number) => {
      if (idx < 0 || idx > 4) {
        photoFrame.classList.remove("open", "is-dual");
        return;
      }
      const m = MEMBERS[idx];
      photoFrame.style.setProperty("--frame-accent", m.color);
      photoFrame.style.setProperty("--frame-glow", hexToRgba(m.color, 0.44));

      const isDual = idx === HOUSE3_IDX;
      photoFrame.classList.toggle("is-dual", isDual);

      photoCanvas1.innerHTML = buildPhotoCanvasHTML(photos[idx], `House ${idx + 1} photo 1`);

      if (isDual) {
        photoFrameBox2.style.display = "block";
        photoCanvas2.innerHTML = buildPhotoCanvasHTML(house3Extra, "House 3 photo 2");
      } else {
        photoFrameBox2.style.display = "none";
      }

      photoCaption.textContent = m.caption;
      photoFrame.classList.add("open");
    };

    fetch("/api/family", { cache: "no-store" })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (disposed || !json?.success || !Array.isArray(json.data)) return;
        for (let i = 0; i < 5; i++) {
          photos[i] = typeof json.data[i] === "string" ? json.data[i] : "";
        }
        house3Extra = typeof json.house3Extra === "string" ? json.house3Extra : "";
        if (topHouseIndex >= 0) renderPhotoFrame(topHouseIndex);
      })
      .catch(() => {});

    const openPhotoPicker = (subIndex: number) => {
      if (topHouseIndex < 0) return;
      activeSubIndex = topHouseIndex === HOUSE3_IDX ? subIndex : 0;
      pickingPhoto = true;
      photoInput.value = "";
      photoInput.click();
    };

    const onFrame1Click = (e: Event) => {
      e.stopPropagation();
      openPhotoPicker(0);
    };
    const onFrame1Key = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openPhotoPicker(0);
      }
    };
    const onFrame2Click = (e: Event) => {
      e.stopPropagation();
      openPhotoPicker(1);
    };
    const onFrame2Key = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        openPhotoPicker(1);
      }
    };

    const onPhotoInputChange = async (e: Event) => {
      const input = e.target as HTMLInputElement;
      const file = input.files?.[0];
      pickingPhoto = false;
      if (!file || topHouseIndex < 0) return;
      const idx = topHouseIndex;
      const subIdx = idx === HOUSE3_IDX ? activeSubIndex : 0;
      try {
        const formData = new FormData();
        formData.append("slot_index", String(idx));
        formData.append("sub_index", String(subIdx));
        formData.append("file", file);
        const res = await fetch("/api/family", { method: "POST", body: formData });
        const json = await res.json().catch(() => null);
        if (disposed || !res.ok || !json?.success || !json?.data?.photo_url) return;
        const url = String(json.data.photo_url);
        if (idx === HOUSE3_IDX && subIdx === 1) {
          house3Extra = url;
        } else {
          photos[idx] = url;
        }
        if (topHouseIndex === idx) renderPhotoFrame(idx);
      } catch {}
    };
    const onWindowFocus = () => {
      pickingPhoto = false;
    };

    photoFrameBox1.addEventListener("click", onFrame1Click);
    photoFrameBox1.addEventListener("keydown", onFrame1Key);
    photoFrameBox2.addEventListener("click", onFrame2Click);
    photoFrameBox2.addEventListener("keydown", onFrame2Key);
    photoInput.addEventListener("change", onPhotoInputChange);
    window.addEventListener("focus", onWindowFocus);

    nodesLayer.innerHTML = "";

    const triggerVertexPulse = (idx: number) => {
      const { verts } = getGeometry();
      const v = verts[idx];
      const color = MEMBERS[idx].color;
      activeIndex = idx;
      nodeEls.forEach((el, i) => el.classList.toggle("active", i === idx));
      if (activeTimer) clearTimeout(activeTimer);
      activeTimer = setTimeout(() => {
        activeIndex = -1;
        nodeEls.forEach((el) => el.classList.remove("active"));
      }, 1400);

      spawnShockwave(v.x, v.y, color, Math.min(W, H) * 0.36);
    };

    const triggerHarmonyPulse = () => {
      const { cx, cy } = getGeometry();
      harmonyFlash = 1.0;
      spawnShockwave(cx, cy, "#f5c96b", Math.min(W, H) * 0.42);
      spawnShockwave(cx, cy, "#5ce1e6", Math.min(W, H) * 0.32);
    };

    const nodeEls = MEMBERS.map((m, idx) => {
      const el = document.createElement("div");
      el.className = "vertex-house";
      el.setAttribute("role", "button");
      el.setAttribute("tabindex", "0");
      el.setAttribute("aria-label", `House vertex ${idx + 1}`);
      el.style.setProperty("--accent", m.color);
      el.style.setProperty("--accent-soft", hexToRgba(m.color, 0.42));
      el.style.setProperty("--accent-glow", hexToRgba(m.color, 0.48));
      el.innerHTML = `
        <div class="house-wrap">
          <div class="house-aura"></div>
          ${createHouseSVG(m, idx)}
        </div>
      `;

      el.addEventListener("click", (e) => {
        e.stopPropagation();
        triggerVertexPulse(idx);
      });
      el.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          triggerVertexPulse(idx);
        }
      });
      el.addEventListener("mouseenter", () => {
        hoveredIndex = idx;
      });
      el.addEventListener("mouseleave", () => {
        if (hoveredIndex === idx) hoveredIndex = -1;
      });

      nodesLayer.appendChild(el);
      return el;
    });

    const onCoreClick = (e: Event) => {
      e.stopPropagation();
      triggerHarmonyPulse();
    };
    const onCoreKey = (e: KeyboardEvent) => {
      if (e.key === "Enter" || e.key === " ") {
        e.preventDefault();
        triggerHarmonyPulse();
      }
    };
    coreNode.addEventListener("click", onCoreClick);
    coreNode.addEventListener("keydown", onCoreKey);

    const TOP_THRESHOLD = 0.34;

    const draw = () => {
      time += 0.016;
      pointer.x += (pointer.tx - pointer.x) * 0.06;
      pointer.y += (pointer.ty - pointer.y) * 0.06;
      harmonyFlash = Math.max(0, harmonyFlash - 0.015);

      if (!pickingPhoto) {
        baseRotation = (baseRotation + 0.018) % (Math.PI * 2);
      }

      ctx.clearRect(0, 0, W, H);
      const { cx, cy, radius, verts } = getGeometry();

      let closestIdx = -1;
      let minDiff = Infinity;
      for (let i = 0; i < 5; i++) {
        const d = angleDist(verts[i].angle, -Math.PI / 2);
        if (d < minDiff) {
          minDiff = d;
          closestIdx = i;
        }
      }
      const nowAtTop = minDiff <= TOP_THRESHOLD ? closestIdx : -1;
      if (nowAtTop !== topHouseIndex) {
        topHouseIndex = nowAtTop;
        nodeEls.forEach((el, i) => el.classList.toggle("at-top", i === topHouseIndex));
        renderPhotoFrame(topHouseIndex);

      }

      const nebulaGrad = ctx.createRadialGradient(cx, cy, radius * 0.08, cx, cy, radius * 2.1);
      nebulaGrad.addColorStop(0, `rgba(245, 201, 107, ${0.14 + harmonyFlash * 0.22})`);
      nebulaGrad.addColorStop(0.45, "rgba(56, 102, 198, 0.09)");
      nebulaGrad.addColorStop(1, "rgba(3, 5, 13, 0)");
      ctx.fillStyle = nebulaGrad;
      ctx.fillRect(0, 0, W, H);

      for (const s of bgStars) {
        const twinkle = 0.45 + 0.55 * Math.sin(time * s.speed * 60 + s.phase);
        const sx = (s.x * W + pointer.x * -12 * s.depth + W) % W;
        const sy = (s.y * H + pointer.y * -10 * s.depth + H) % H;
        ctx.globalAlpha = twinkle * 0.8;
        ctx.fillStyle = s.hue;
        ctx.beginPath();
        ctx.arc(sx, sy, s.r, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(time * 0.65);
      ctx.strokeStyle = `rgba(245, 201, 107, ${0.15 + harmonyFlash * 0.25})`;
      ctx.lineWidth = 1;
      ctx.setLineDash([4, 9]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 1.13, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.strokeStyle = "rgba(92, 225, 230, 0.22)";
      for (let d = 0; d < 60; d++) {
        const a = (d * Math.PI * 2) / 60;
        const inner = radius * (d % 5 === 0 ? 1.05 : 1.08);
        const outer = radius * 1.11;
        ctx.beginPath();
        ctx.moveTo(Math.cos(a) * inner, Math.sin(a) * inner);
        ctx.lineTo(Math.cos(a) * outer, Math.sin(a) * outer);
        ctx.stroke();
      }

      ctx.rotate(-time * 0.45);
      ctx.strokeStyle = "rgba(92, 225, 230, 0.18)";
      ctx.lineWidth = 1.1;
      ctx.setLineDash([14, 12, 3, 12]);
      ctx.beginPath();
      ctx.arc(0, 0, radius * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();

      ctx.lineWidth = 1.15;
      for (const [a, b] of PENT_EDGES) {
        const va = verts[a];
        const vb = verts[b];
        const g = ctx.createLinearGradient(va.x, va.y, vb.x, vb.y);
        g.addColorStop(0, hexToRgba(MEMBERS[a].color, 0.34));
        g.addColorStop(1, hexToRgba(MEMBERS[b].color, 0.34));
        ctx.strokeStyle = g;
        ctx.beginPath();
        ctx.moveTo(va.x, va.y);
        ctx.lineTo(vb.x, vb.y);
        ctx.stroke();
      }

      for (let i = 0; i < 5; i++) {
        const v = verts[i];
        const active = i === activeIndex || i === hoveredIndex || i === topHouseIndex;
        const g = ctx.createLinearGradient(v.x, v.y, cx, cy);
        g.addColorStop(0, hexToRgba(MEMBERS[i].color, active ? 0.9 : 0.4));
        g.addColorStop(1, `rgba(255, 244, 204, ${active ? 0.9 : 0.24})`);
        ctx.strokeStyle = g;
        ctx.lineWidth = active ? 2.4 : 1.15;
        ctx.beginPath();
        ctx.moveTo(v.x, v.y);
        ctx.lineTo(cx, cy);
        ctx.stroke();
      }

      for (const [a, b] of STAR_EDGES) {
        const va = verts[a];
        const vb = verts[b];
        const active =
          a === activeIndex ||
          b === activeIndex ||
          a === hoveredIndex ||
          b === hoveredIndex ||
          a === topHouseIndex ||
          b === topHouseIndex;
        const g = ctx.createLinearGradient(va.x, va.y, vb.x, vb.y);
        g.addColorStop(0, hexToRgba(MEMBERS[a].color, active ? 0.98 : 0.72));
        g.addColorStop(0.5, `rgba(255, 248, 220, ${active ? 0.96 : 0.48 + harmonyFlash * 0.4})`);
        g.addColorStop(1, hexToRgba(MEMBERS[b].color, active ? 0.98 : 0.72));

        ctx.save();
        ctx.strokeStyle = g;
        ctx.lineWidth = active ? 3.8 : 2.1;
        ctx.shadowColor = active ? MEMBERS[topHouseIndex >= 0 ? topHouseIndex : a].color : "#f5c96b";
        ctx.shadowBlur = active ? 18 : 11;
        ctx.beginPath();
        ctx.moveTo(va.x, va.y);
        ctx.lineTo(vb.x, vb.y);
        ctx.stroke();
        ctx.restore();
      }

      const corePulse = 1 + Math.sin(time * 2.0) * 0.1;
      const coreGlow = ctx.createRadialGradient(cx, cy, 3, cx, cy, 34 * corePulse + harmonyFlash * 28);
      coreGlow.addColorStop(0, "rgba(255, 252, 232, 0.94)");
      coreGlow.addColorStop(0.32, "rgba(245, 201, 107, 0.58)");
      coreGlow.addColorStop(0.68, "rgba(92, 225, 230, 0.18)");
      coreGlow.addColorStop(1, "rgba(245, 201, 107, 0)");
      ctx.fillStyle = coreGlow;
      ctx.beginPath();
      ctx.arc(cx, cy, 34 * corePulse + harmonyFlash * 28, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = `rgba(255, 244, 204, ${0.46 + harmonyFlash * 0.48})`;
      ctx.lineWidth = 1.3;
      ctx.beginPath();
      ctx.arc(cx, cy, 20 * corePulse, 0, Math.PI * 2);
      ctx.stroke();

      for (let i = shockwaves.length - 1; i >= 0; i--) {
        const sw = shockwaves[i];
        sw.r += 4.2;
        sw.alpha = Math.max(0, 1 - sw.r / sw.maxR);
        if (sw.alpha <= 0) {
          shockwaves.splice(i, 1);
          continue;
        }
        ctx.strokeStyle = hexToRgba(sw.color, sw.alpha * 0.8);
        ctx.lineWidth = 2.0 * sw.alpha + 0.5;
        ctx.beginPath();
        ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
        ctx.stroke();
      }

      verts.forEach((v, i) => {
        nodeEls[i].style.left = `${v.x}px`;
        nodeEls[i].style.top = `${v.y}px`;
      });
      coreNode.style.left = `${cx}px`;
      coreNode.style.top = `${cy}px`;

      rafId = requestAnimationFrame(draw);
    };

    const onPointerMove = (e: PointerEvent) => {
      const rect = stage.getBoundingClientRect();
      pointer.tx = ((e.clientX - rect.left) / W - 0.5) * 2;
      pointer.ty = ((e.clientY - rect.top) / H - 0.5) * 2;
    };
    const onPointerLeave = () => {
      pointer.tx = 0;
      pointer.ty = 0;
    };

    stage.addEventListener("pointermove", onPointerMove);
    stage.addEventListener("pointerleave", onPointerLeave);

    rafId = requestAnimationFrame(draw);

    return () => {
      disposed = true;
      cancelAnimationFrame(rafId);
      if (activeTimer) clearTimeout(activeTimer);
      window.removeEventListener("resize", resize);
      window.removeEventListener("focus", onWindowFocus);
      ro?.disconnect();
      photoFrameBox1.removeEventListener("click", onFrame1Click);
      photoFrameBox1.removeEventListener("keydown", onFrame1Key);
      photoFrameBox2.removeEventListener("click", onFrame2Click);
      photoFrameBox2.removeEventListener("keydown", onFrame2Key);
      photoInput.removeEventListener("change", onPhotoInputChange);
      coreNode.removeEventListener("click", onCoreClick);
      coreNode.removeEventListener("keydown", onCoreKey);
      stage.removeEventListener("pointermove", onPointerMove);
      stage.removeEventListener("pointerleave", onPointerLeave);
      nodesLayer.innerHTML = "";
    };
  }, [unlocked]);

  return (
    <div className="family-page-root">
      <main className="mobile-frame" id="stage" ref={stageRef} aria-label="Five-star constellation mobile view">
        {!unlocked ? (
          <section className="family-lock-screen" aria-label="Family access lock">
            <div className="family-lock-card">
              <div className="family-lock-icon" aria-hidden="true">🔒</div>
              <h1 className="family-lock-title">నా పంచ ప్రాణాలు</h1>
              <p className="family-lock-subtitle">Enter password for family access</p>
              <form className="family-lock-form" onSubmit={handleUnlock}>
                <input
                  type="password"
                  className="family-lock-input"
                  value={passwordInput}
                  onChange={(e) => {
                    setPasswordInput(e.target.value);
                    if (passwordError) setPasswordError("");
                  }}
                  placeholder="Password"
                  autoComplete="off"
                  autoFocus
                />
                <button type="submit" className="family-lock-btn">Open</button>
                <div className="family-lock-error" role="alert">{passwordError}</div>
              </form>
            </div>
          </section>
        ) : (
          <>
            <canvas id="cosmos" ref={canvasRef} />
            <div className="vignette" />

            <h1 className="mobile-heading">నా పంచ ప్రాణాలు</h1>

            <div className="photo-frame-slot" id="photo-frame" ref={photoFrameRef}>
              <div className="photo-frames-row">
                <div
                  className="photo-frame-box"
                  ref={photoFrameBox1Ref}
                  role="button"
                  tabIndex={0}
                  aria-label="Tap to add or change photo"
                >
                  <div className="photo-frame-inner">
                    <div className="photo-canvas" ref={photoCanvas1Ref}>
                      <div className="photo-placeholder">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span className="photo-hint">Tap to add</span>
                      </div>
                    </div>
                  </div>
                </div>

                <div
                  className="photo-frame-box"
                  ref={photoFrameBox2Ref}
                  role="button"
                  tabIndex={0}
                  aria-label="Tap to add or change second photo for house 3"
                  style={{ display: "none" }}
                >
                  <div className="photo-frame-inner">
                    <div className="photo-canvas" ref={photoCanvas2Ref}>
                      <div className="photo-placeholder">
                        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round">
                          <rect x="3" y="3" width="18" height="18" rx="3" ry="3" />
                          <circle cx="8.5" cy="8.5" r="1.5" />
                          <polyline points="21 15 16 10 5 21" />
                        </svg>
                        <span className="photo-hint">Tap to add</span>
                      </div>
                    </div>
                  </div>
                </div>
              </div>

              <div className="photo-frame-caption" ref={photoCaptionRef} />
            </div>

            <input type="file" id="photo-input" ref={photoInputRef} accept="image/*" />

            <div id="core-node" ref={coreNodeRef} role="button" tabIndex={0} aria-label="Send harmony pulse across all five houses" />

            <div id="nodes-layer" ref={nodesLayerRef} />

            <footer className="mobile-footer">IDEAL FAMILY</footer>
          </>
        )}
      </main>
    </div>
  );
}
