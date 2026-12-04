# CampusGrid — Campus Operations & Community Hub

CampusGrid is a full-stack **MERN + Socket.io** campus operations dashboard built in plain **JavaScript (Node.js / Express)** and **React (JSX + Vite + Tailwind CSS v4)**. It centralizes Lost & Found claims, Campus Maintenance Complaints, Volunteer Drives, Live Campus Chat, and Role-Based Administration behind security-hardened authentication and real-time updates.

---

## Key Features

### Core Modules
- **Operations Overview Dashboard**: Live KPI cards, resolution-rate semicircle gauge with **SLA metrics** (Average Resolution Hours, 48h SLA target compliance), weekly comparative activity bar chart, complaint category breakdown, upcoming volunteer drives with live remaining slots, and CSV export.
- **Campus Complaints (Table + Kanban + Activity Timeline)**:
  - Dual **Table** and **3-Column Kanban Board** (`Submitted`, `In Progress`, `Resolved`) with admin drag-and-drop and quick status transition buttons.
  - **Per-Ticket Activity Timeline** tracking submission, coordinator assignments, status transitions, and notes with actor attribution and timestamps.
  - Private evidence upload (images & PDFs) and one-click CSV export.
- **Lost & Found Portal**:
  - Report lost or found items with photo attachments and category/location filters.
  - **Staff/Admin Claim Verification Workflow**: Requires ownership proof and staff/admin confirmation before high-value items can be marked as claimed.
  - **PII Protection**: Hides email addresses and phone numbers on public cards; full contact details are restricted to staff and admins.
- **Dynamic Volunteer Drives**:
  - Live drive cards with real-time slot capacity bars (`remainingSlots / totalSlots`), 1-click drive pre-selection, and full-drive slot enforcement (`409 Conflict` when full).
  - Staff & admins can create campus drives; admins can approve registrations and delete drives.
- **Real-Time Chat & Notifications**:
  - Instant **Socket.io** campus-wide channels, peer messaging, and real-time notification center (`Mark read` / `Mark all read`).
  - Channel moderation controls allowing staff/admins to mute or ban abusive users from campus-wide channels.
- **Admin Console & Audit Logs**:
  - Manage user accounts, role promotions, staff request approvals, manual account verification, and **Account Suspension** (blocks login while preserving historical tickets/items).
  - Searchable **Admin Audit Log** tracking role changes, suspensions, deletions, claim verifications, and complaint updates, with CSV export.

### Productivity & UX
- **Persisted Dark Mode**: Instant light/dark theme switching (`localStorage` + system preference fallback) with CSP-safe pre-paint initialization.
- **Global Command Palette (`Ctrl/Cmd + K`)**: Keyboard-navigable quick launcher searching pages, complaints, lost/found items, volunteer drives, campus directory members, and theme toggle.
- **Safe CSV Export**: Exports operations tables, complaints, and audit logs with UTF-8 BOM and spreadsheet formula-injection protection.

### Security Hardening
- **Session & Token Hardening**: Short-lived access tokens + refresh token flow and `tokenVersion` checks per user so password resets, role changes, or **"Log out of all devices"** immediately invalidate older sessions.
- **Admin 2FA & Account Protections**: TOTP Two-Factor Authentication (QR code setup), OTP email verification, password reset flow, and account lockout safeguards.
- **Quota & Abuse Controls**: Per-minute and daily posting quotas for student complaints, lost/found posts, and chat messages.
- **Upload & HTTP Security**: Magic-byte file signature inspection, EXIF metadata stripping from uploaded photos, signed/private evidence URLs, security headers (`Content-Security-Policy`, `X-Content-Type-Options`, production HSTS), and MongoDB `$` query-operator sanitization.

---

## Tech Stack

| Layer | Technologies |
| --- | --- |
| **Frontend** | React 19 (JSX), Vite 8, React Router 7, Tailwind CSS v4, Lucide React, GSAP, Axios, `qrcode`, Socket.io Client |
| **Backend** | Node.js (ESM), Express 4, Mongoose 8, MongoDB, Socket.io 4, Multer |
| **Auth & Security** | `jsonwebtoken` (Access + Refresh + `tokenVersion`), `bcryptjs`, `cookie-parser`, custom TOTP 2FA, Magic-Byte & EXIF sanitizer, NoSQL operator sanitizer, CSP headers |
| **Media & Email** | Cloudinary (optional cloud storage + local private uploads fallback), Nodemailer (SMTP transactional alerts) |
| **Tooling** | Custom zero-TypeScript syntax/import verifier (`backend/scripts/checkSyntax.js`) |

---

## Project Structure

```text
CampusGrid/
├── backend/
│   ├── config/          # MongoDB connection & Socket.io setup
│   ├── controller/      # Auth, Dashboard, Complaints, Lost & Found, Volunteers, Chat, Users, Uploads
│   ├── middleware/      # JWT protection, RBAC roles, security headers, sanitization, error handling
│   ├── model/           # Mongoose schemas (User, Complaint, LostFoundItem, Volunteer, VolunteerEvent, Message, Notification, AuditLog)
│   ├── routes/          # Express REST API routers (/api/*)
│   ├── scripts/         # Syntax & zero-TypeScript check script
│   ├── utils/           # Validators, audit logger, file signature & EXIF security, email templates, TOTP
│   ├── index.js         # Standalone Express + Socket.io entry point
│   └── package.json
├── frontend/
│   ├── src/
│   │   ├── assets/      # Brand logo mark
│   │   ├── components/  # Kanban board, Activity timeline, Command palette, KPI gauge, Charts, Modals, 2FA QR
│   │   ├── context/     # AuthContext, SocketContext, ThemeContext
│   │   ├── hooks/       # GSAP entrance animation hook
│   │   ├── layouts/     # Responsive sidebar + top bar layout
│   │   ├── pages/       # Overview, Lost & Found, Complaints, Volunteers, Chat, Admin, Settings, Auth pages
│   │   ├── services/    # Axios client & API endpoint wrappers
│   │   └── utils/       # CSV export & date/URL formatters
│   ├── index.html
│   ├── vite.config.js
│   └── package.json
└── README.md