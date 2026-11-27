# University Campus Management System (`CampusSync`)

**Course:** Backend Development Capstone Project  
**Selected Project:** Project 1 — University Campus Management System  
**Tech Stack:** Node.js, Express.js, MongoDB, Mongoose, JWT (`jsonwebtoken`), `bcryptjs`, Node `EventEmitter`, Socket.IO  

---

## 1. Overview

`CampusSync` is a role-based university administration backend built around clean MVC separation. It streamlines day-to-day academic workflows across **Administrators**, **Faculty Members**, and **Students**:

- **Administrators** manage the user directory, courses, sections, faculty teaching assignments, student enrollments, university-wide announcements, and campus analytics.
- **Faculty Members** view their assigned sections, mark class-session attendance, amend records within a configurable edit window (with a mandatory audit reason), export attendance sheets as CSV, and broadcast notices to their own courses/sections.
- **Students** view their enrolled courses and weekly timetable, check subject-wise attendance percentages, receive real-time low-attendance alerts when their percentage drops below 75%, and view targeted announcements.

An interactive **Campus Portal & API/Socket Workbench** is also served at `/` so faculty evaluators can test multi-role RBAC, inspect live JSON responses, and observe real-time Socket.IO room broadcasts side-by-side alongside Postman.

---

## 2. Syllabus Coverage & Technical Highlights

| Syllabus Unit | How It Is Demonstrated in This Project |
| :--- | :--- |
| **Unit 1: Node.js Fundamentals** | Core `http`, `events`, `fs`, `path`, and `process` modules (`src/server.js`, `src/middleware/loggerMiddleware.js`, `src/events/campusEvents.js`); graceful `SIGINT`/`SIGTERM` shutdown; `/api/health` process telemetry. |
| **Unit 2: Express.js & MVC** | Modular separation across `models/`, `controllers/`, `routes/`, `middleware/`, `events/`, and `utils/`; RESTful status codes (`200`, `201`, `400`, `401`, `403`, `404`, `409`); centralized error handler (`errorMiddleware.js`). |
| **Unit 3: MongoDB & Mongoose** | 7 Mongoose models with references (`ObjectId` + `populate`), schema validation, 10+ compound/unique/text indexes, and **3 multi-stage Aggregation Pipelines** (`reportController.js` & `attendanceController.js`). |
| **Unit 4: Security & Real-Time** | `dotenv` config, `bcryptjs` password hashing (10 salt rounds), short-lived **JWT Access Token** + rotating **JWT Refresh Token**, RBAC middleware (`authorizeRoles`), **EventEmitter** domain bus (`campusEvents.js`), and JWT-authenticated **Socket.IO** rooms (`src/socket/index.js`). |

### Advanced Features Implemented (Section 6 of Assignment)
1. **Immutable Attendance Audit Trail:** Every attendance correction via `PATCH /api/attendance/:id` requires a reason and records `{ previousStatus, newStatus, changedBy, reason, changedAt }`.
2. **Downloadable CSV Attendance Reports:** `GET /api/reports/attendance/export-csv` streams RFC-4180 CSV summaries directly from MongoDB aggregation results.
3. **Configurable Attendance Thresholds & Automated Low-Attendance Alerts:** Courses define `minAttendancePercent` (default `75%`); marking attendance automatically checks student percentages via `EventEmitter` and dispatches persistent + real-time Socket.IO warnings.
4. **Section Timetable Schedule Module:** Sections store structured weekly lecture slots (`day`, `startTime`, `endTime`, `room`).

---

## 3. Folder Structure

```text
campus-management-system/
├── docs/
│   ├── API_DOCUMENTATION.md          # Complete REST & Socket.IO endpoint reference
│   ├── DATABASE_DESIGN.md            # Schemas, ER relationships & index design
│   └── PROJECT_REPORT.md             # Full 15-section Capstone Project Report
├── postman/
│   └── Campus_Management_System.postman_collection.json
├── public/                           # Optional interactive demo portal & live Socket/API inspector
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── scripts/
│   ├── seed.js                       # Standalone MongoDB sample data seeder
│   └── test-api.js                   # 20-case automated positive/negative/RBAC API test runner
├── src/
│   ├── config/
│   │   └── db.js                     # Mongoose connection (supports Atlas/local mongod + zero-config embedded fallback)
│   ├── controllers/
│   │   ├── authController.js
│   │   ├── userController.js
│   │   ├── courseController.js
│   │   ├── sectionController.js
│   │   ├── enrollmentController.js
│   │   ├── attendanceController.js
│   │   ├── announcementController.js
│   │   └── reportController.js
│   ├── events/
│   │   └── campusEvents.js           # Node EventEmitter domain event bus
│   ├── middleware/
│   │   ├── authMiddleware.js         # JWT verification & RBAC authorizeRoles()
│   │   ├── validateMiddleware.js     # express-validator error formatter
│   │   ├── loggerMiddleware.js       # Core fs/path request timing logger
│   │   └── errorMiddleware.js        # Centralized error normalization (CastError, 11000, ValidationError)
│   ├── models/
│   │   ├── User.js
│   │   ├── Course.js
│   │   ├── Section.js
│   │   ├── Enrollment.js
│   │   ├── Attendance.js
│   │   ├── Announcement.js
│   │   └── Notification.js
│   ├── routes/                       # Express routers with validation chains
│   ├── socket/
│   │   └── index.js                  # JWT-protected Socket.IO server & room subscriptions
│   ├── utils/
│   │   ├── ApiError.js
│   │   ├── asyncHandler.js
│   │   ├── csvGenerator.js
│   │   ├── seedData.js
│   │   └── tokenUtils.js
│   ├── app.js                        # Express app & middleware pipeline
│   └── server.js                     # HTTP server bootstrap & graceful shutdown
├── .env.example
├── .gitignore
└── package.json
```

---

## 4. Prerequisites & Installation

- **Node.js:** v18+ (tested on Node v20 LTS)
- **MongoDB:** Local `mongod` / MongoDB Atlas URI **OR** zero-setup embedded MongoDB (automatically starts if `MONGO_URI` is left blank in development/evaluation).

```bash
# 1. Navigate into project directory
cd campus-management-system

# 2. Install dependencies
npm install

# 3. Configure environment variables
cp .env.example .env
```

### Environment Variables (`.env`)

| Variable | Sample Value | Purpose |
| :--- | :--- | :--- |
| `PORT` | `5000` | HTTP & WebSocket server port |
| `NODE_ENV` | `development` | Environment mode (`development` / `production`) |
| `MONGO_URI` | `mongodb://127.0.0.1:27017/campus_management_db` | Leave empty to auto-start embedded local MongoDB 7.0 |
| `AUTO_SEED_DEMO` | `true` | Automatically seeds sample university dataset when DB is empty |
| `JWT_ACCESS_SECRET` | `your_access_secret` | Secret used to sign short-lived Access Tokens |
| `JWT_REFRESH_SECRET` | `your_refresh_secret` | Secret used to sign Refresh Tokens |
| `JWT_ACCESS_EXPIRES` | `30m` | Access token validity window |
| `JWT_REFRESH_EXPIRES` | `7d` | Refresh token validity window |
| `DEFAULT_ATTENDANCE_THRESHOLD` | `75` | Default minimum attendance % for shortage alerts |
| `ATTENDANCE_EDIT_WINDOW_HOURS` | `48` | Window during which faculty can amend attendance with reason |

---

## 5. Running, Seeding & Testing

```bash
# Seed realistic university dataset into external MongoDB (optional if AUTO_SEED_DEMO=true)
npm run seed

# Start server in production/standard mode
npm start

# Start server with nodemon auto-reload
npm run dev

# Run the 20-scenario automated API & RBAC test suite
npm run test:api
```

---

## 6. Pre-Seeded Evaluation Accounts

All seeded accounts share the password: **`Password@123`** (hashed with `bcryptjs` prior to storage).

| Role | Name | Email | Roll / Employee ID | Notes |
| :--- | :--- | :--- | :--- | :--- |
| **Administrator** | Dr. Rajeshwar Verma | `admin@campus.edu.in` | — | Full platform access |
| **Faculty** | Prof. Meera Krishnan | `meera.krishnan@campus.edu.in` | `FAC-CSE-101` | Assigned to `CSE304 (SEC-A)` & `CSE311 (SEC-A)` |
| **Faculty** | Dr. Arvind Deshmukh | `arvind.deshmukh@campus.edu.in` | `FAC-CSE-104` | Assigned to `CSE304 (SEC-B)` & `CSE302 (SEC-A)` |
| **Student** | Aarav Sharma | `aarav.sharma@student.campus.edu.in` | `23CSE1001` | 83.33% attendance in CSE304 (Eligible) |
| **Student** | Diya Nair | `diya.nair@student.campus.edu.in` | `23CSE1002` | 100% attendance in CSE304 (Eligible) |
| **Student** | Rohan Kulkarni | `rohan.kulkarni@student.campus.edu.in` | `23CSE1003` | 50.0% attendance in CSE304 (Shortage + Audit Trail) |
| **Student** | Ishita Chatterjee | `ishita.chatterjee@student.campus.edu.in` | `23CSE1004` | 66.67% attendance in CSE304 (Shortage) |

---

## 7. Additional Documentation

- **Database Schema & Index Design:** [`docs/DATABASE_DESIGN.md`](docs/DATABASE_DESIGN.md)
- **REST & Socket.IO API Reference:** [`docs/API_DOCUMENTATION.md`](docs/API_DOCUMENTATION.md)
- **Full 15-Section Capstone Report:** [`docs/PROJECT_REPORT.md`](docs/PROJECT_REPORT.md)
- **Postman Collection:** [`postman/Campus_Management_System.postman_collection.json`](postman/Campus_Management_System.postman_collection.json)
