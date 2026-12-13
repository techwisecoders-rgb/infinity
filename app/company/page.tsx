"use client";

import React, { useState } from "react";
import "./company.css";

const JOB_ROLES = [
  "Software Engineer",
  "Data Scientist",
  "UI/UX Designer",
  "Product Manager",
  "Web Developer",
  "Mobile App Developer",
  "AI / ML Engineer",
  "Cloud Architect",
  "Cybersecurity Analyst",
  "DevOps Engineer",
  "Full Stack Developer",
  "Blockchain Developer",
  "Game Developer",
  "QA Engineer",
  "Database Administrator",
  "Network Engineer",
  "Systems Administrator",
  "IT Support Specialist",
  "Graphic Designer",
  "Video Editor",
  "Content Creator",
  "Digital Marketer",
  "Copywriter",
  "Photographer",
  "Filmmaker",
  "Music Producer",
  "Animator",
  "3D Artist",
  "Illustrator",
  "Voiceover Artist",
  "Teacher",
  "Professor",
  "Academic Tutor",
  "Career Counselor",
  "EdTech Specialist",
  "Doctor",
  "Nurse",
  "Pharmacist",
  "Dentist",
  "Physiotherapist",
  "Psychologist",
  "Surgeon",
  "Veterinarian",
  "Nutritionist",
  "Lab Technician",
  "Accountant",
  "Financial Analyst",
  "Investment Banker",
  "Tax Consultant",
  "Auditor",
  "Lawyer",
  "Legal Advisor",
  "Paralegal",
  "Civil Servant",
  "Policy Analyst",
  "Entrepreneur",
  "Business Analyst",
  "Operations Manager",
  "HR Manager",
  "Recruiter",
  "Sales Executive",
  "Customer Support Specialist",
  "Supply Chain Manager",
  "Logistics Coordinator",
  "Project Manager",
  "Architect",
  "Civil Engineer",
  "Mechanical Engineer",
  "Electrical Engineer",
  "Aerospace Engineer",
  "Chemical Engineer",
  "Robotics Engineer",
  "Environmental Scientist",
  "Research Scientist",
  "Biotechnologist",
  "Journalist",
  "News Anchor",
  "Podcaster",
  "Author",
  "Translator",
  "Social Media Manager",
  "Brand Strategist",
  "Event Planner",
  "Real Estate Agent",
  "Interior Designer",
  "Fashion Designer",
  "Chef",
  "Baker",
  "Hotel Manager",
  "Travel Agent",
  "Pilot",
  "Flight Attendant",
  "Electrician",
  "Carpenter",
  "Mechanic",
  "Fitness Trainer",
  "Yoga Instructor",
  "Sports Coach",
  "Social Worker",
  "Freelancer",
];

function handleCompanyDownload(btn: HTMLButtonElement) {
  const card = btn.closest(".social-post-card");
  if (!card) return;
  const img = card.querySelector("img.post-image, .post-media-container img") as HTMLImageElement | null;
  const vid = card.querySelector("video.post-video, video source") as (HTMLVideoElement | HTMLSourceElement | null);
  const mediaUrl = img?.src || (vid as HTMLVideoElement | null)?.currentSrc || (vid as HTMLSourceElement | null)?.src || "";
  if (mediaUrl) {
    const a = document.createElement("a");
    a.href = mediaUrl;
    a.download = "infinity-company-media";
    a.target = "_blank";
    a.rel = "noopener noreferrer";
    document.body.appendChild(a);
    a.click();
    a.remove();
    return;
  }
  const text = (card.querySelector(".post-text")?.textContent || "Infinity Company").trim();
  const blob = new Blob([text], { type: "text/plain;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = "infinity-company-post.txt";
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function handleCompanyShare() {
  const url = typeof window !== "undefined" ? window.location.href : "";
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    navigator.share({ title: "Infinity Company", url }).catch(() => {});
  } else if (typeof navigator !== "undefined" && navigator.clipboard && url) {
    navigator.clipboard.writeText(url).catch(() => {});
  }
}

function PostActions() {
  return (
    <div className="post-actions">
      <div className="action-group-left">
        <button type="button" className="action-btn" disabled tabIndex={-1} aria-disabled="true">
          <i className="fa-regular fa-heart" />
        </button>
        <button type="button" className="action-btn" disabled tabIndex={-1} aria-disabled="true">
          <i className="fa-regular fa-comment" />
        </button>
        <button type="button" className="action-btn" disabled tabIndex={-1} aria-disabled="true">
          <i className="fa-solid fa-retweet" />
        </button>
      </div>
      <div className="action-group-right">
        <button
          type="button"
          className="action-btn company-right-action"
          title="Phone"
          onClick={() => { window.location.href = "tel:9963935878"; }}
        >
          <i className="fa-solid fa-phone" />
        </button>
        <button
          type="button"
          className="action-btn company-right-action"
          title="Mail"
          onClick={() => { window.location.href = "mailto:universalcompanyteam@gmail.com"; }}
        >
          <i className="fa-solid fa-envelope" />
        </button>
        <button
          type="button"
          className="action-btn company-right-action"
          title="Location"
          onClick={() => { window.open("https://maps.app.goo.gl/6jHiViFsWVCJn2sw6", "_blank", "noopener,noreferrer"); }}
        >
          <i className="fa-solid fa-location-dot" />
        </button>
        <button
          type="button"
          className="action-btn company-right-action"
          title="WhatsApp"
          onClick={() => { window.open("https://wa.me/919963935878", "_blank", "noopener,noreferrer"); }}
        >
          <i className="fa-brands fa-whatsapp" />
        </button>
        <button
          type="button"
          className="action-btn company-right-action"
          title="Share"
          onClick={handleCompanyShare}
        >
          <i className="fa-regular fa-paper-plane" />
        </button>
        <button
          type="button"
          className="action-btn company-right-action"
          title="Download"
          onClick={(e) => handleCompanyDownload(e.currentTarget)}
        >
          <i className="fa-solid fa-download" style={{ fontSize: "1.1rem" }} />
        </button>
      </div>
    </div>
  );
}

function FollowButton() {
  return (
    <button type="button" className="follow-btn" disabled tabIndex={-1} aria-disabled="true">
      + Follow
    </button>
  );
}

export default function CompanyPage() {
  const [activeCategory, setActiveCategory] = useState<"software" | "edutech">(
    "software"
  );
  const [exploreSlideIndex, setExploreSlideIndex] = useState(0);

  const handleCompanyFooterNav = (
    target: "images" | "videos" | "home" | "menu" | "space"
  ) => {
    try {
      if (typeof window !== "undefined" && window.parent && window.parent !== window) {
        const p = window.parent as unknown as Record<string, ((...args: unknown[]) => void) | undefined>;
        if (typeof p.closeCompanyStartupOverlay === "function") {
          p.closeCompanyStartupOverlay();
        }
        const footerItems = window.parent.document?.querySelectorAll?.(".fixed-footer .footer-item");
        if (target === "images" && typeof p.filterFeed === "function") {
          p.filterFeed("image", footerItems?.[0]);
          return;
        }
        if (target === "videos" && typeof p.filterFeed === "function") {
          p.filterFeed("video", footerItems?.[1]);
          return;
        }
        if (target === "home" && typeof p.filterFeed === "function") {
          p.filterFeed("all", footerItems?.[2]);
          return;
        }
        if (target === "menu" && typeof p.toggleMarketPage === "function") {
          p.toggleMarketPage();
          return;
        }
        if (target === "space" && typeof p.toggleJobsPage === "function") {
          p.toggleJobsPage();
          return;
        }
      }
    } catch {}
    if (target === "home") {
      // Hard navigation is intentional: the destination is the legacy SPA,
      // whose bootstrap only runs on a full page load.
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/";
    } else {
      // eslint-disable-next-line @next/next/no-location-assign-relative-destination
      window.location.href = "/?view=" + target;
    }
  };

    const moveExploreCarousel = (step: number) => {
    setExploreSlideIndex((prev) => (prev + step + 2) % 2);
  };

  return (
    <div className="infinity-company-root">
      <section className="social-media-page">
        {/* COMPANY SOCIAL ACCOUNT PAGE (standalone – always visible) */}
        <div className="profile-container" id="personalProfilePage">
          {/* TOP COMPANY DIVISION TABS */}
          <div className="company-category-header">
            <button
              type="button"
              className={`company-cat-btn${activeCategory === "software" ? " active" : ""}`}
              onClick={() => setActiveCategory("software")}
            >
              SOFTWARE
            </button>
            <button
              type="button"
              className={`company-cat-btn${activeCategory === "edutech" ? " active" : ""}`}
              onClick={() => setActiveCategory("edutech")}
            >
              EDUTECH
            </button>
          </div>

          {/* CENTERED COMPANY HEADING */}
          <h2
            style={{
              fontFamily: "Aldrich, 'Orbitron', sans-serif",
              fontSize: "1.2rem",
              fontWeight: 1000,
              textAlign: "center",
              color: "#00f0ff",
              margin: "5px 0 0 0",
              letterSpacing: "1px",
            }}
          >
            INFINITY COMPANY
          </h2>
          <hr
            style={{
              border: "none",
              height: "1px",
              background: "rgba(0, 240, 255, 0.3)",
              width: "100%",
              margin: "12px 0 16px 0",
            }}
          />

          {/* SOFTWARE SECTION & ITS DEDICATED FEED */}
          <div
            id="softwareSection"
            className="company-sub-section"
            style={{
              display: activeCategory === "software" ? "block" : "none",
            }}
          >
            <div
              className="social-feed"
              id="softwareFeed"
              style={{
                marginTop: "15px",
                display: activeCategory === "software" ? "flex" : "none",
              }}
            >
              {/* 1. Text Post Slot */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #ff007f, #7f00ff)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 10:00 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Write a software division update..."
                  style={{
                    textAlign: "center",
                    padding: "10px 4px",
                    lineHeight: 1.6,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 800,
                      letterSpacing: "1px",
                    }}
                  >
                    💫<span style={{ color: "#00f0ff" }}>HELLO UNIVERSE</span>💫
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.9)",
                    }}
                  >
                    Hearty Welcome To
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.99rem",
                      fontWeight: 900,
                      letterSpacing: "2px",
                      color: "yellow",
                      margin: "6px 0",
                      textShadow: "0 0 10px rgba(255, 0, 127, 0.4)",
                    }}
                  >
                    ✨INFINITY✨
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.9)",
                    }}
                  >
                    Introducing You All
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.0rem",
                      fontWeight: 800,
                      letterSpacing: "0.8px",
                      color: "#00ff66",
                      marginTop: "4px",
                    }}
                  >
                    &quot;THE NEW AGE OF SOCIAL MEDIA&quot;
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 2nd Message Text Post Slot */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #ff007f)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 10:15 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Write a software division update..."
                  style={{
                    fontFamily: "'Times New Roman', Times, serif",
                    textAlign: "center",
                    padding: "12px 6px",
                    lineHeight: 1.7,
                  }}
                >
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#00f0ff",
                      letterSpacing: "0.5px",
                    }}
                  >
                    IT&apos;S YOUR WORKSPACE.
                  </div>
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#ff007f",
                      letterSpacing: "0.5px",
                      marginTop: "4px",
                    }}
                  >
                    IT&apos;S YOUR OFFICE.
                  </div>
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#ffd700",
                      letterSpacing: "0.5px",
                      marginTop: "4px",
                    }}
                  >
                    IT&apos;S YOUR MARKETPLACE.
                  </div>
                  <div
                    style={{
                      fontSize: "1rem",
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.92)",
                      marginTop: "10px",
                    }}
                  >
                    Overally, It&apos;s A
                  </div>
                  <div
                    style={{
                      fontSize: "1.3rem",
                      fontWeight: 900,
                      color: "#00ff66",
                      letterSpacing: "1px",
                      marginTop: "2px",
                    }}
                  >
                    ALL IN ONE PLATFORM
                  </div>
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      fontStyle: "italic",
                      color: "#ff9900",
                      marginTop: "10px",
                    }}
                  >
                    Whatever You Do, Express Here..
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 3rd Message Text Post Slot */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00ff66, #7f00ff)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 10:30 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text"
                  style={{
                    textAlign: "center",
                    padding: "12px 6px",
                    lineHeight: 1.7,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 800,
                      color: "#00f0ff",
                      letterSpacing: "0.8px",
                    }}
                  >
                    Whether You Are A
                  </div>
                  <div style={{ margin: "12px auto", maxWidth: "300px" }}>
                    <select
                      aria-label="Select your job role"
                      defaultValue=""
                      style={{
                        width: "100%",
                        padding: "10px 12px",
                        background: "rgba(0, 240, 255, 0.08)",
                        border: "1px solid #00f0ff",
                        color: "#ffffff",
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "1rem",
                        fontWeight: 700,
                        outline: "none",
                        cursor: "pointer",
                      }}
                    >
                      <option
                        value=""
                        disabled
                        style={{
                          background: "#0a0a12",
                          color: "rgba(255,255,255,0.6)",
                        }}
                      >
                        -- Select Your Job Role --
                      </option>
                      {JOB_ROLES.map((role) => (
                        <option
                          key={role}
                          value={role}
                          style={{ background: "#0a0a12", color: "#ffffff" }}
                        >
                          {role}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#ff007f",
                      marginTop: "6px",
                    }}
                  >
                    Whatever Job You Do
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 800,
                      color: "#00ff66",
                      letterSpacing: "0.8px",
                      marginTop: "2px",
                    }}
                  >
                    Just Express Here Everything
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 4th Message Image Post Slot */}
              <div className="social-post-card" data-type="image">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #ff9900, #ff007f)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 10:45 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add image caption..."
                  style={{
                    textAlign: "center",
                    padding: "6px 4px",
                    lineHeight: 1.5,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#00f0ff",
                      letterSpacing: "0.6px",
                    }}
                  >
                    Launching Our Social Media
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.2rem",
                      fontWeight: 900,
                      color: "yellow",
                      letterSpacing: "1px",
                      marginTop: "2px",
                    }}
                  >
                    <span style={{ color: "orange" }}>&quot;Infinity&quot;</span>{" "}
                    Official Logo
                  </div>
                </div>
                <div className="profile-feed-media-preview">
                  <img
                    src="https://cdn.corenexis.com/f/09YGTjp0.png"
                    alt="Infinity Official Logo"
                  />
                </div>
                <PostActions />
              </div>

              {/* 5th Message Board of Directors Post Slot */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #ffd700, #ff007f)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 11:00 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text"
                  style={{ textAlign: "center", padding: "10px 4px" }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "0.9rem",
                      fontWeight: 800,
                      color: "#00f0ff",
                      letterSpacing: "1px",
                    }}
                  >
                    OUR UNIVERSAL FOUNDER
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "0.9rem",
                      fontWeight: 800,
                      color: "#00ff66",
                      letterSpacing: "1px",
                      marginTop: "4px",
                    }}
                  >
                    OUR UNIVERSAL CEO
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 900,
                      color: "yellow",
                      letterSpacing: "1.2px",
                      marginTop: "6px",
                      marginBottom: "14px",
                    }}
                  >
                    OUR BOARD OF DIRECTORS
                  </div>

                  {/* Middle Chair (Centerpiece) */}
                  <div
                    style={{
                      background: "rgba(255, 0, 127, 0.12)",
                      border: "1px solid orange",
                      padding: "10px 8px",
                      marginBottom: "10px",
                      boxShadow: "0 0 12px rgba(255, 0, 127, 0.2)",
                    }}
                  >
                    <div
                      style={{
                        fontFamily: "'Orbitron', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 900,
                        color: "#ffffff",
                        marginTop: "3px",
                        letterSpacing: "0.5px",
                      }}
                    >
                      KUTIKUPPALA PRIYANKA
                    </div>
                  </div>

                  {/* Left & Right Chairs */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "8px",
                      marginBottom: "8px",
                    }}
                  >
                    <div
                      style={{
                        background: "rgba(0, 240, 255, 0.08)",
                        border: "1px solid rgba(0, 240, 255, 0.45)",
                        padding: "9px 6px",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          fontSize: "0.9rem",
                          fontWeight: 700,
                          color: "#ffffff",
                          marginTop: "3px",
                        }}
                      >
                        TAMMINENI JHANSIRANI
                      </div>
                    </div>
                    <div
                      style={{
                        background: "rgba(0, 240, 255, 0.08)",
                        border: "1px solid rgba(0, 240, 255, 0.45)",
                        padding: "9px 6px",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          fontSize: "0.9rem",
                          fontWeight: 700,
                          color: "#ffffff",
                          marginTop: "3px",
                        }}
                      >
                        TAMMINENI RAMANARAO
                      </div>
                    </div>
                  </div>

                  {/* Left First & Right Second Chairs */}
                  <div
                    style={{
                      display: "grid",
                      gridTemplateColumns: "1fr 1fr",
                      gap: "8px",
                    }}
                  >
                    <div
                      style={{
                        background: "rgba(0, 255, 102, 0.07)",
                        border: "1px solid rgba(0, 255, 102, 0.4)",
                        padding: "9px 6px",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          fontSize: "0.9rem",
                          fontWeight: 700,
                          color: "#ffffff",
                          marginTop: "3px",
                        }}
                      >
                        PERUMALLA SURYA KOWSHIK
                      </div>
                    </div>
                    <div
                      style={{
                        background: "rgba(0, 255, 102, 0.07)",
                        border: "1px solid rgba(0, 255, 102, 0.4)",
                        padding: "9px 6px",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          fontSize: "0.9rem",
                          fontWeight: 700,
                          color: "#ffffff",
                          marginTop: "3px",
                        }}
                      >
                        MALLU MOUNITH REDDY
                      </div>
                    </div>
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 6th Message Explore Carousel Post Slot */}
              <div className="social-post-card" data-type="image">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #7f00ff)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 11:15 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text"
                  style={{
                    textAlign: "center",
                    padding: "6px 4px 10px 4px",
                    lineHeight: 1.5,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.1rem",
                      fontWeight: 900,
                      color: "#00f0ff",
                      letterSpacing: "1px",
                    }}
                  >
                    EXPLORE THE{" "}
                    <span style={{ color: "yellow" }}>&quot;INFINITY&quot;</span>
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#00ff66",
                      letterSpacing: "1.2px",
                      marginTop: "2px",
                    }}
                  >
                    EVERY CORNER OF THE UNIVERSE
                  </div>
                </div>

                {/* Carousel Container */}
                <div
                  id="exploreInfinityCarousel"
                  style={{
                    position: "relative",
                    width: "100%",
                    border: "1px solid rgba(0, 240, 255, 0.35)",
                    background: "rgba(0, 240, 255, 0.04)",
                    overflow: "hidden",
                  }}
                >
                  <div
                    className="explore-slide"
                    style={{
                      display: exploreSlideIndex === 0 ? "block" : "none",
                    }}
                  >
                    <div
                      style={{
                        padding: "10px 12px",
                        borderBottom: "1px solid rgba(0, 240, 255, 0.2)",
                        textAlign: "center",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Orbitron', sans-serif",
                          fontSize: "1rem",
                          fontWeight: 800,
                          color: "#ffffff",
                          letterSpacing: "1px",
                        }}
                      >
                        HOME PAGE
                      </div>
                      <div
                        style={{
                          fontFamily: "'Rajdhani', sans-serif",
                          fontSize: "0.9rem",
                          fontWeight: 600,
                          color: "#00f0ff",
                          marginTop: "2px",
                        }}
                      >
                        PUBLIC FEED
                      </div>
                    </div>
                    <img
                      src="https://cdn.corenexis.com/f/45K2upzx.jpeg"
                      alt="HOME PAGE"
                      style={{
                        width: "100%",
                        maxHeight: "360px",
                        objectFit: "contain",
                        display: "block",
                        background: "#050508",
                      }}
                    />
                  </div>
                  <div
                    className="explore-slide"
                    style={{
                      display: exploreSlideIndex === 1 ? "block" : "none",
                    }}
                  >
                    <div
                      style={{
                        padding: "10px 12px",
                        borderBottom: "1px solid rgba(0, 240, 255, 0.2)",
                        textAlign: "center",
                      }}
                    >
                      <div
                        style={{
                          fontFamily: "'Orbitron', sans-serif",
                          fontSize: "1rem",
                          fontWeight: 800,
                          color: "#ffffff",
                          letterSpacing: "1px",
                        }}
                      >
                        SPACE
                      </div>
                    </div>
                    <img
                      src="https://cdn.corenexis.com/f/AaYkpzWc.png"
                      alt="NETWORK PAGE"
                      style={{
                        width: "100%",
                        maxHeight: "360px",
                        objectFit: "contain",
                        display: "block",
                        background: "#050508",
                      }}
                    />
                  </div>

                  {/* Prev / Next Controls */}
                  <button
                    type="button"
                    onClick={() => moveExploreCarousel(-1)}
                    aria-label="Previous slide"
                    style={{
                      position: "absolute",
                      top: "55%",
                      left: "8px",
                      transform: "translateY(-50%)",
                      background: "rgba(5, 5, 8, 0.8)",
                      border: "1px solid #00f0ff",
                      color: "#00f0ff",
                      width: "32px",
                      height: "32px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.9rem",
                    }}
                  >
                    <i className="fa-solid fa-chevron-left" />
                  </button>
                  <button
                    type="button"
                    onClick={() => moveExploreCarousel(1)}
                    aria-label="Next slide"
                    style={{
                      position: "absolute",
                      top: "55%",
                      right: "8px",
                      transform: "translateY(-50%)",
                      background: "rgba(5, 5, 8, 0.8)",
                      border: "1px solid #00f0ff",
                      color: "#00f0ff",
                      width: "32px",
                      height: "32px",
                      cursor: "pointer",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "center",
                      fontSize: "0.9rem",
                    }}
                  >
                    <i className="fa-solid fa-chevron-right" />
                  </button>
                </div>

                <PostActions />
              </div>

              {/* 7th Message Support QR Post Slot */}
              <div className="social-post-card" data-type="image">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00ff66, #00f0ff)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 11:25 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add support message..."
                  style={{
                    textAlign: "center",
                    padding: "8px 4px",
                    lineHeight: 1.5,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1rem",
                      fontWeight: 800,
                      letterSpacing: "0.8px",
                    }}
                  >
                    <span style={{ color: "#00f0ff" }}>Support Us</span>
                    <span style={{ color: "rgba(255,255,255,0.5)" }}> / </span>
                    <span style={{ color: "#ff007f" }}>Donate For Us</span>
                    <span style={{ color: "rgba(255,255,255,0.5)" }}> / </span>
                    <span style={{ color: "#00ff66" }}>Sponsor Us</span>
                  </div>
                </div>
                <div
                  className="profile-feed-media-preview"
                  style={{ textAlign: "center", padding: "6px 0" }}
                >
                  <div
                    style={{
                      background: "rgba(0, 240, 255, 0.08)",
                      border: "1px solid rgba(0, 240, 255, 0.4)",
                      padding: "10px 12px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        color: "#00f0ff",
                      }}
                    >
                      <i
                        className="fa-solid fa-phone"
                        style={{ marginRight: "6px" }}
                      />
                      Ph No:{" "}
                    </span>
                    <a
                      href="tel:9963935878"
                      style={{
                        fontFamily: "'Orbitron', sans-serif",
                        fontSize: "1rem",
                        fontWeight: 800,
                        color: "#ffffff",
                        textDecoration: "none",
                        letterSpacing: "0.8px",
                      }}
                    >
                      9963935878
                    </a>
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.85rem",
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.75)",
                      marginTop: "8px",
                      letterSpacing: "0.5px",
                    }}
                  >
                    SCAN QR TO SUPPORT INFINITY
                  </div>
                </div>
                <PostActions />
              </div>

              {/* Final Contact Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #ff007f)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 11:35 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text"
                  style={{
                    padding: "12px 6px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      background: "rgba(0, 240, 255, 0.08)",
                      border: "1px solid rgba(0, 240, 255, 0.4)",
                      padding: "10px 12px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        color: "#00f0ff",
                      }}
                    >
                      <i
                        className="fa-solid fa-phone"
                        style={{ marginRight: "6px" }}
                      />
                      Ph No:{" "}
                    </span>
                    <a
                      href="tel:9963935878"
                      style={{
                        fontFamily: "'Orbitron', sans-serif",
                        fontSize: "1rem",
                        fontWeight: 800,
                        color: "#ffffff",
                        textDecoration: "none",
                        letterSpacing: "0.8px",
                      }}
                    >
                      9963935878
                    </a>
                  </div>
                  <div
                    style={{
                      background: "rgba(255, 0, 127, 0.08)",
                      border: "1px solid rgba(255, 0, 127, 0.4)",
                      padding: "10px 12px",
                      wordBreak: "break-all",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        color: "#ff007f",
                      }}
                    >
                      <i
                        className="fa-solid fa-envelope"
                        style={{ marginRight: "6px" }}
                      />
                      Email:{" "}
                    </span>
                    <a
                      href="mailto:universalcompanyteam@gmail.com"
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "1.02rem",
                        fontWeight: 700,
                        color: "#00ff66",
                        textDecoration: "underline",
                      }}
                    >
                      universalcompanyteam@gmail.com
                    </a>
                  </div>
                </div>
                <PostActions />
              </div>

              {/* Core Innovation Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #ff007f)",
                    }}
                  >
                    HAI
                  </div>
                  <div className="post-author-info">
                    <h4>COMPANY MEMBERS</h4>
                    <span>1 OCT 2026 • 10:15 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Write a software division update..."
                  style={{
                    fontFamily: "'Times New Roman', Times, serif",
                    textAlign: "center",
                    padding: "12px 6px",
                    lineHeight: 1.7,
                  }}
                >
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#00f0ff",
                      letterSpacing: "0.5px",
                    }}
                  >
                    THIS IS JUST THE BEGINNING
                  </div>
                  <div
                    style={{
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#ffd700",
                      letterSpacing: "0.5px",
                      marginTop: "4px",
                    }}
                  >
                    THE MAIN CORE INNOVATION
                  </div>
                  <div
                    style={{
                      fontSize: "1.3rem",
                      fontWeight: 900,
                      color: "#00ff66",
                      letterSpacing: "1px",
                      marginTop: "2px",
                    }}
                  >
                    IS ABOUT TO LAUNCH
                  </div>
                </div>
                <PostActions />
              </div>
            </div>
          </div>

          {/* EDUTECH SECTION & ITS DEDICATED FEED */}
          <div
            id="edutechSection"
            className="company-sub-section"
            style={{
              display: activeCategory === "edutech" ? "block" : "none",
            }}
          >
            <div
              className="social-feed"
              id="edutechFeed"
              style={{
                marginTop: "15px",
                display: activeCategory === "edutech" ? "flex" : "none",
              }}
            >
              {/* 1. Edutech Text Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #00ff66)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 11:00 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Write an edutech curriculum update..."
                  style={{
                    textAlign: "center",
                    padding: "12px 6px",
                    lineHeight: 1.65,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 800,
                      letterSpacing: "1px",
                    }}
                  >
                    💫<span style={{ color: "#00f0ff" }}>HELLO UNIVERSE</span>💫
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "white",
                      marginTop: "6px",
                      letterSpacing: "0.6px",
                    }}
                  >
                    Hearty Welcome To
                  </div>
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.15rem",
                      fontWeight: 900,
                      letterSpacing: "1.2px",
                      color: "yellow",
                      margin: "6px 0",
                      textShadow: "0 0 10px rgba(255, 0, 127, 0.35)",
                    }}
                  >
                    ✨ADHARSHAM VAIVIDYALAYAM✨
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.05rem",
                      fontWeight: 700,
                      color: "#00ff66",
                      letterSpacing: "0.5px",
                    }}
                  >
                    Where Your Child Is Our Child
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 2nd Edutech Image Post */}
              <div className="social-post-card" data-type="image">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #ff007f)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 11:30 AM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add caption..."
                  style={{
                    textAlign: "center",
                    padding: "8px 4px",
                    lineHeight: 1.55,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "1.15rem",
                      fontWeight: 900,
                      color: "#ffffff",
                      letterSpacing: "1px",
                    }}
                  >
                    Universal Educations
                  </div>
                  <div style={{ textAlign: "center", marginTop: "6px" }}>
                    <a
                      href="https://www.universaleducations.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-block",
                        padding: "10px 20px",
                        background: "rgba(0, 240, 255, 0.14)",
                        border: "1px solid #00f0ff",
                        color: "#00f0ff",
                        textDecoration: "none",
                        fontSize: "0.95rem",
                        letterSpacing: "0.6px",
                        boxShadow: "0 0 12px rgba(0, 240, 255, 0.25)",
                      }}
                    >
                      <i
                        className="fa-solid fa-globe"
                        style={{ marginRight: "6px" }}
                      />
                      www.universaleducations.com
                    </a>
                  </div>
                </div>
                <div className="profile-feed-media-preview">
                  <img
                    src="https://cdn.corenexis.com/f/rucd455e.png"
                    alt="Universal Educations"
                    style={{
                      width: "100%",
                      maxHeight: "360px",
                      objectFit: "contain",
                      background: "#050508",
                      border: "1px solid rgba(0, 240, 255, 0.25)",
                    }}
                  />
                </div>
                <PostActions />
              </div>

              {/* 3rd Edutech Text Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #ffd700, #00ff66)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 12:00 PM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add caption..."
                  style={{
                    textAlign: "center",
                    padding: "12px 6px",
                    lineHeight: 1.7,
                  }}
                >
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1.1rem",
                      fontWeight: 700,
                      color: "#00ff66",
                      letterSpacing: "0.4px",
                    }}
                  >
                    Every child has unique talents.
                  </div>
                  <div
                    style={{
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "1rem",
                      fontWeight: 600,
                      color: "rgba(255, 255, 255, 0.9)",
                      marginTop: "6px",
                    }}
                  >
                    So looking deeply into
                  </div>
                  <div style={{ textAlign: "center", marginTop: "6px" }}>
                    <a
                      href="https://www.sirchildren.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-block",
                        padding: "10px 20px",
                        background: "rgba(0, 240, 255, 0.14)",
                        border: "1px solid #00f0ff",
                        color: "#00f0ff",
                        textDecoration: "none",
                        fontSize: "0.95rem",
                        letterSpacing: "0.6px",
                        boxShadow: "0 0 12px rgba(0, 240, 255, 0.25)",
                      }}
                    >
                      <i
                        className="fa-solid fa-globe"
                        style={{ marginRight: "6px" }}
                      />
                      www.sirchildren.com
                    </a>
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 4th Edutech Text Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #ff007f, #00f0ff)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 12:30 PM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add caption..."
                  style={{
                    padding: "8px 2px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "8px",
                  }}
                >
                  <div
                    style={{
                      borderLeft: "3px solid #00f0ff",
                      background: "rgba(0, 240, 255, 0.06)",
                      padding: "8px 10px",
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      letterSpacing: "0.4px",
                    }}
                  >
                    WE WILL FULFILL YOUR DREAMS,{" "}
                    <span style={{ color: "#00f0ff" }}>
                      YOUR AIMS, YOUR TARGETS, YOUR GOALS
                    </span>
                  </div>
                  <div
                    style={{
                      borderLeft: "3px solid #ff007f",
                      background: "rgba(255, 0, 127, 0.06)",
                      padding: "8px 10px",
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      letterSpacing: "0.4px",
                    }}
                  >
                    IF YOU ARE DEFINED BY YOUR SKILLS AND TALENTS,{" "}
                    <span style={{ color: "#ff007f" }}>
                      THEN WE WILL BUILD YOUR FUTURE
                    </span>
                  </div>
                  <div
                    style={{
                      borderLeft: "3px solid #00ff66",
                      background: "rgba(0, 255, 102, 0.06)",
                      padding: "8px 10px",
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      letterSpacing: "0.4px",
                    }}
                  >
                    IF YOU HAVE THE VISION,{" "}
                    <span style={{ color: "#00ff66" }}>
                      WE WILL TURN IT INTO REALITY
                    </span>
                  </div>
                  <div
                    style={{
                      borderLeft: "3px solid #ffd700",
                      background: "rgba(255, 215, 0, 0.06)",
                      padding: "8px 10px",
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      letterSpacing: "0.4px",
                    }}
                  >
                    IF YOU HAVE INNOVATIVE IDEAS,{" "}
                    <span style={{ color: "#ffd700" }}>
                      WE WILL GIVE THEM LIFE
                    </span>
                  </div>
                  <div
                    style={{
                      borderLeft: "3px solid #c084fc",
                      background: "rgba(192, 132, 252, 0.07)",
                      padding: "8px 10px",
                      fontFamily: "'Rajdhani', sans-serif",
                      fontSize: "0.95rem",
                      fontWeight: 700,
                      color: "#ffffff",
                      letterSpacing: "0.4px",
                    }}
                  >
                    EACH AND EVERY STUDENT SHOULD GET{" "}
                    <span style={{ color: "#c084fc" }}>
                      EQUAL OPPORTUNITIES.
                    </span>
                  </div>
                  <div
                    style={{
                      borderLeft: "3px solid #ff9900",
                      background: "rgba(255, 153, 0, 0.08)",
                      padding: "9px 10px",
                      fontFamily: "'Orbitron', sans-serif",
                      fontSize: "0.9rem",
                      fontWeight: 900,
                      color: "#ff9900",
                      letterSpacing: "0.8px",
                      textAlign: "center",
                    }}
                  >
                    MERIT BASED SCHOLARSHIPS
                  </div>
                  <div style={{ textAlign: "center", marginTop: "6px" }}>
                    <a
                      href="https://www.universalstartups.com"
                      target="_blank"
                      rel="noopener noreferrer"
                      style={{
                        display: "inline-block",
                        padding: "10px 20px",
                        background: "rgba(0, 240, 255, 0.14)",
                        border: "1px solid #00f0ff",
                        color: "#00f0ff",
                        textDecoration: "none",
                        fontSize: "0.95rem",
                        letterSpacing: "0.6px",
                        boxShadow: "0 0 12px rgba(0, 240, 255, 0.25)",
                      }}
                    >
                      <i
                        className="fa-solid fa-globe"
                        style={{ marginRight: "6px" }}
                      />
                      www.universalstartups.com
                    </a>
                  </div>
                </div>
                <PostActions />
              </div>

              {/* 5th Edutech Telugu Message Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00f0ff, #ffd700)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 1:00 PM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text profile-feed-caption"
                  data-placeholder="Add caption..."
                  style={{
                    fontFamily: "'Noto Sans Telugu', 'Rajdhani', sans-serif",
                    padding: "10px 4px",
                    lineHeight: 1.75,
                    fontSize: "0.96rem",
                    color: "rgba(255, 255, 255, 0.92)",
                    display: "flex",
                    flexDirection: "column",
                    gap: "12px",
                  }}
                >
                  <div
                    style={{
                      borderLeft: "3px solid #00f0ff",
                      paddingLeft: "10px",
                    }}
                  >
                    పేదరికం వల్లగాని, వైకల్యం వల్లగాని ఎటువంటి ప్రతికూల పరిస్థితుల వల్లనైనా సరే విద్యార్థుల చదువు ఆగరాదని{" "}
                    <span style={{ color: "#00f0ff", fontWeight: 700 }}>
                      ఆదర్శమ్ వైవిద్యాలయన్
                    </span>{" "}
                    ఉపాధ్యాయులుగా మేము ప్రతి విద్యార్థికు నాణ్యమైన సమాన విద్యావకాశాలను అందించేందుకు పలుకుతున్నాము నవశకానికి నాంది.
                  </div>

                  <div
                    style={{
                      borderLeft: "3px solid #ffd700",
                      paddingLeft: "10px",
                    }}
                  >
                    ఉన్నత చదువులు చదువుకునే దిశగా, మట్టిలో మాణిక్యాలను, లోకజ్ఞానం కలిగిన పిల్లలను, తెలివిగల విద్యార్థులను, నలుమూలలున్న ప్రతిభావంతుల్ని వెలికి తీయడం కొరకై, మేము{" "}
                    <span style={{ color: "#ffd700", fontWeight: 700 }}>
                      మహాద్భుతమైన శుభప్రదముగల స్కాలర్షిప్ పరీక్షను
                    </span>{" "}
                    నిర్వహిస్తున్నాము.
                  </div>

                  <div
                    style={{
                      background: "rgba(255, 0, 127, 0.08)",
                      border: "1px solid rgba(255, 0, 127, 0.45)",
                      padding: "10px 12px",
                    }}
                  >
                    <span style={{ color: "#ff007f", fontWeight: 800 }}>
                      ✔︎✯☞ టాప్ ర్యాంకర్లుగా
                    </span>{" "}
                    ఉత్తీర్ణత సాధించుకున్న అగ్రశ్రేణులకు, విద్యార్థులు కలలుగన్న, కోరుకున్న పాఠశాలలో అడ్మిషన్,{" "}
                    <span style={{ color: "#00ff66", fontWeight: 700 }}>
                      నూరు శాతం స్కాలర్షిప్ ఎమౌంట్, ఉపకార వేతనాలు
                    </span>{" "}
                    పొందుతారు. ఆ విద్యాసంవత్సరం మొత్తము మీద చెల్లించాల్సిన ఫీజుకు మేము బాధ్యత వహిస్తాము.
                  </div>

                  <div
                    style={{
                      background: "rgba(0, 255, 102, 0.07)",
                      border: "1px solid rgba(0, 255, 102, 0.4)",
                      padding: "10px 12px",
                    }}
                  >
                    <span style={{ color: "#00ff66", fontWeight: 800 }}>
                      ✔︎✯☞ రెండో లెవెల్లో
                    </span>{" "}
                    ఉత్తీర్ణత సాధించుకున్న మెరిట్ విద్యార్థులకు ప్రైజ్ మనీ లభిస్తుంది. మన ఆదర్శమ్ వైవిద్యాలయన్ పాఠశాల నందు ఉన్న ఫీజులుకన్నా, విద్యార్థి కోరుకున్న, వెసులుబాటుగా భావించిన వేరొక పాఠశాల నందు ఇంక ఎంత అధికంగా చెల్లించవలసి వస్తుందో లెక్కించి, విద్యార్థులకు ఆ మిగిలిన ఎమౌంటును ప్రైజ్ మనీగా అందిస్తాము.
                  </div>

                  <div
                    style={{
                      background: "rgba(0, 240, 255, 0.07)",
                      borderTop: "2px solid #00f0ff",
                      padding: "10px 12px",
                    }}
                  >
                    <div
                      style={{
                        color: "#00f0ff",
                        fontWeight: 800,
                        fontSize: "1.02rem",
                        marginBottom: "4px",
                      }}
                    >
                      మా అంతిమ లక్ష్యం:
                    </div>
                    విద్యార్థులు కన్నా లక్ష్యాలను సాకారం చేయడమే మా అంతిమ లక్ష్యం. వాల కలల ప్రపంచాన్ని నిజం చేపిస్తాము. ఓ గొప్ప సాధకులుగా తీర్చిదిద్దుతాము. ప్రతి విద్యార్థిలో ఆత్మవిశ్వాసాన్ని పెంపొందిస్తాము. సమాజానికి ఉపయోగపడే బాధ్యతాయుత పౌరులుగా తయారు చేస్తాము. ప్రపంచమే తన వైపు చూసేలా విద్యార్థులను మార్గనిర్దేశం చేస్తాము.
                  </div>
                  <div className="profile-feed-media-preview">
                    <img
                      src="https://cdn.corenexis.com/f/kHv2m09R.png"
                      alt="Universal Educations"
                      style={{
                        width: "100%",
                        maxHeight: "360px",
                        objectFit: "contain",
                        background: "#050508",
                        border: "1px solid rgba(0, 240, 255, 0.25)",
                      }}
                    />
                  </div>
                </div>
                <PostActions />
              </div>

              {/* Final Contact Post */}
              <div className="social-post-card" data-type="text">
                <div className="post-header">
                  <div
                    className="post-avatar"
                    style={{
                      background: "linear-gradient(135deg, #00ff66, #00f0ff)",
                    }}
                  >
                    EDU
                  </div>
                  <div className="post-author-info">
                    <h4>ADHARSHAM VAIVIDYALAYAM</h4>
                    <span>2 OCT 2026 • 1:30 PM</span>
                  </div>
                  <FollowButton />
                </div>
                <div
                  className="post-text"
                  style={{
                    padding: "12px 6px",
                    display: "flex",
                    flexDirection: "column",
                    gap: "10px",
                    textAlign: "center",
                  }}
                >
                  <div
                    style={{
                      background: "rgba(0, 240, 255, 0.08)",
                      border: "1px solid rgba(0, 240, 255, 0.4)",
                      padding: "10px 12px",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        color: "#00f0ff",
                      }}
                    >
                      <i
                        className="fa-solid fa-phone"
                        style={{ marginRight: "6px" }}
                      />
                      Ph No:{" "}
                    </span>
                    <a
                      href="tel:9963935878"
                      style={{
                        fontFamily: "'Orbitron', sans-serif",
                        fontSize: "1rem",
                        fontWeight: 800,
                        color: "#ffffff",
                        textDecoration: "none",
                        letterSpacing: "0.8px",
                      }}
                    >
                      9963935878
                    </a>
                  </div>
                  <div
                    style={{
                      background: "rgba(255, 0, 127, 0.08)",
                      border: "1px solid rgba(255, 0, 127, 0.4)",
                      padding: "10px 12px",
                      wordBreak: "break-all",
                    }}
                  >
                    <span
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "0.95rem",
                        fontWeight: 700,
                        color: "#ff007f",
                      }}
                    >
                      <i
                        className="fa-solid fa-envelope"
                        style={{ marginRight: "6px" }}
                      />
                      Email:{" "}
                    </span>
                    <a
                      href="mailto:universalcompanyteam@gmail.com"
                      style={{
                        fontFamily: "'Rajdhani', sans-serif",
                        fontSize: "1.02rem",
                        fontWeight: 700,
                        color: "#00ff66",
                        textDecoration: "underline",
                      }}
                    >
                      universalcompanyteam@gmail.com
                    </a>
                  </div>
                </div>
                <PostActions />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Homepage Fixed Footer */}
      <footer className="fixed-footer">
        <div
          className="footer-item"
          onClick={() => handleCompanyFooterNav("images")}
        >
          <i className="fa-solid fa-images footer-icon" />
          <span className="footer-label">Images</span>
        </div>

        <div
          className="footer-item"
          onClick={() => handleCompanyFooterNav("videos")}
        >
          <i className="fa-solid fa-video footer-icon" />
          <span className="footer-label">Videos</span>
        </div>

        <div
          className="footer-item active"
          onClick={() => handleCompanyFooterNav("home")}
        >
          <i className="fa-solid fa-house footer-icon" />
          <span className="footer-label">HOME</span>
        </div>

        <div
          className="footer-item"
          onClick={() => handleCompanyFooterNav("menu")}
        >
          <i className="fa-solid fa-briefcase footer-icon" />
          <span className="footer-label">MENU</span>
        </div>

        <div
          className="footer-item"
          onClick={() => handleCompanyFooterNav("space")}
        >
          <i className="fa-solid fa-rocket footer-icon" />
          <span className="footer-label">SPACE</span>
        </div>
      </footer>

    </div>
  );
}
