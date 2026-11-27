# CAPSTONE PROJECT REPORT
## Project 1: University Campus Management System (`CampusSync`)

---

### 1. Cover Page & Project Metadata
- **Project Title:** University Campus Management System (`CampusSync`)
- **Course / Subject:** Backend Development Capstone Assignment (100 Marks Evaluation)
- **Technology Stack:** Node.js (v20), Express.js (v4), MongoDB (v7), Mongoose (v8), JWT, bcryptjs, Socket.IO (v4)
- **Architecture Pattern:** Layered MVC + Event-Driven Domain Bus (`EventEmitter`)

---

### 2. Abstract / Executive Summary
Universities manage tightly coupled academic workflows—course offerings, section timetables, faculty teaching assignments, student enrollments, daily lecture attendance, shortage monitoring, and official notices. When handled across disconnected spreadsheets or monolithic portals without strict backend validation, errors such as duplicate enrollments, unauthorized attendance edits, and delayed low-attendance warnings occur routinely.

`CampusSync` addresses these challenges through a secure, modular RESTful and real-time backend built with Node.js, Express.js, and MongoDB. It enforces Role-Based Access Control (RBAC) across Administrators, Faculty, and Students, maintains referential integrity across seven Mongoose collections, computes live attendance and capacity analytics via MongoDB aggregation pipelines, records immutable audit trails for attendance amendments, and delivers instant notifications over JWT-authenticated Socket.IO channels.

---

### 3. Problem Statement
Academic institutions require a centralized backend capable of:
1. Enforcing strict role boundaries so faculty can only record attendance for sections assigned to them and students can only access their own private records.
2. Preventing data anomalies such as duplicate course enrollments, over-capacity sections, or duplicate attendance sheets for the same class session.
3. Calculating real-time subject-wise attendance percentages and proactively alerting students who fall below the mandatory threshold (e.g., 75%).
4. Delivering urgent university, course, and section announcements in real time without polling overhead.

---

### 4. Project Objectives
- Design a maintainable MVC Express.js backend exposing consistent, validated REST APIs.
- Model student–course–section–faculty relationships in MongoDB with appropriate compound and unique indexes.
- Implement `bcryptjs` password hashing and dual-token JWT authentication (short-lived Access Token + rotating Refresh Token).
- Enforce granular RBAC and ownership rules in controllers and middleware.
- Build MongoDB aggregation pipelines for low-attendance shortage detection, subject-wise summaries, and section enrollment utilization.
- Decouple side-effects using Node's `EventEmitter` and push live updates over `Socket.IO` rooms.

---

### 5. Scope and Limitations
- **In Scope:** Multi-role authentication & session rotation, user directory CRUD, course & section management, timetable slots, student enrollments, session attendance marking, time-windowed attendance corrections with audit logs, CSV report exports, aggregation analytics, and real-time announcements/alerts.
- **Limitations:** Fee payment processing, examination grading, and cloud object storage for binary PDF attachments are outside the scope of Project 1 (covered separately under other capstone problem statements).

---

### 6. Functional and Non-Functional Requirements
- **Functional:**
  - *Auth:* Student registration, multi-role login, refresh token rotation, logout invalidation.
  - *Academic Setup:* Course CRUD, Section CRUD with faculty assignment & room schedule, capacity-checked student enrollment.
  - *Attendance:* Bulk session marking, duplicate session prevention, audited single-record correction, subject-wise student dashboard.
  - *Announcements & Reports:* Scoped announcements (`university`, `course`, `section`), low-attendance shortage pipeline, enrollment utilization pipeline, CSV export.
- **Non-Functional:**
  - *Security:* Passwords never stored or serialized in plain text; `helmet` HTTP headers; JWT verification on both HTTP routes and WebSocket handshakes.
  - *Performance:* Indexed foreign keys and compound uniqueness constraints; single-pass server-side aggregations.
  - *Maintainability:* Clear MVC folder separation, centralized error handler, `.env` configuration.

---

### 7. System Architecture and Module Description
Request execution follows a strict, inspectable pipeline:
```text
HTTP Request ──> Helmet/CORS/JSON ──> RequestLogger (fs) ──> Express Router
  ──> authenticate (JWT) ──> authorizeRoles (RBAC) ──> express-validator
  ──> Controller (Business Rules) ──> Mongoose Model ──> MongoDB
                                  └──> CampusEventBus (EventEmitter) ──> Socket.IO Rooms + Notification DB
```

---

### 8. Database Design
Detailed collection schemas, `ObjectId` references, and all 12 MongoDB indexes are documented in `docs/DATABASE_DESIGN.md`. Key integrity guarantees include:
- `Enrollment`: `{ student: 1, course: 1 }` unique index prevents double enrollment.
- `Attendance`: `{ student: 1, course: 1, sessionDate: 1, sessionNumber: 1 }` unique index prevents duplicate session attendance.
- `Section`: `{ course: 1, name: 1, academicTerm: 1 }` unique index prevents duplicate section codes per term.

---

### 9. REST API Documentation
All 28 REST endpoints across `/api/auth`, `/api/users`, `/api/courses`, `/api/sections`, `/api/enrollments`, `/api/attendance`, `/api/announcements`, and `/api/reports` are documented with methods, roles, parameters, and response formats in `docs/API_DOCUMENTATION.md`.

---

### 10. Authentication and Authorization Design
1. **Password Security:** `User` schema `pre('save')` hook hashes passwords with `bcryptjs` (`saltRounds = 10`). `password` and `refreshTokens` have `select: false` and are stripped in `toJSON()`.
2. **Access & Refresh Tokens:** Login issues a short-lived `accessToken` (`30m`) containing `{ id, email, role, name }` and a `refreshToken` (`7d`) stored in the user's server-side whitelist. `POST /api/auth/refresh` verifies and rotates the refresh token, while `POST /api/auth/logout` revokes it.
3. **RBAC + Ownership:** `authorizeRoles('admin', 'faculty')` enforces role gates at the route layer, while controllers enforce resource ownership (e.g., verifying `section.faculty === req.user._id` before allowing attendance marking).

---

### 11. Implementation Details (EventEmitter & Socket.IO Purpose)
- **Why `EventEmitter` (`src/events/campusEvents.js`):** When a faculty member marks attendance for 60 students, the HTTP response should return immediately once `Attendance.insertMany()` succeeds. Emitting `attendance:marked` offloads notification persistence and threshold checks asynchronously, keeping controller latency low and decoupling core attendance logic from notification transport.
- **Why `Socket.IO` (`src/socket/index.js`):** Enables instant push delivery of urgent campus/section announcements (`announcement:new`), live attendance updates (`attendance:updated`), and low-attendance shortage alerts (`attendance:low-alert`) without client polling.

---

### 12. Testing Strategy and Test Cases
An automated 20-assertion integration suite (`scripts/test-api.js`) and a Postman v2.1 collection (`postman/Campus_Management_System.postman_collection.json`) verify:
- **200/201 Positive Flows:** Login, token refresh, course creation, attendance marking, audited correction, student summary, aggregation reports, CSV download, section announcement.
- **400 Validation Failures:** Malformed email, short password, missing required fields.
- **401 Authentication Failures:** Missing/expired Bearer JWT.
- **403 Authorization & Business-Rule Blocks:** Student attempting course creation; Faculty marking another instructor's section; Faculty attempting university-wide broadcast; Student attempting to view another student's attendance.
- **404 Not Found:** Valid ObjectId format that does not exist in MongoDB.
- **409 Conflict:** Duplicate student course enrollment; duplicate attendance submission for the same section/date/session.

---

### 13. Demonstration Workflow
1. Run `npm start` and open `http://localhost:5000` (or import the Postman collection).
2. Sign in as **Admin** (`admin@campus.edu.in`) to inspect the Low-Attendance Aggregation Report (`Rohan Kulkarni` at 50% and `Ishita Chatterjee` at 66.67%), download the CSV report, or create a new course/section.
3. Switch to **Faculty** (`meera.krishnan@campus.edu.in`), mark a new class session for `CSE304 (SEC-A)`, toggle a record with an audit reason, and publish a section announcement—observing live events in the **Real-Time Socket.IO Stream** panel.
4. Switch to **Student** (`rohan.kulkarni@student.campus.edu.in`) to view personal subject-wise attendance summaries, shortage badges, and enrolled weekly schedules.

---

### 14. Conclusion and Future Enhancements
`CampusSync` fulfills all functional, architectural, security, database aggregation, and real-time requirements of the Backend Development Capstone syllabus. Future enhancements could include Redis pub/sub adapters for multi-node Socket.IO horizontal scaling, automated weekly email digests for parents/advisors, and biometric/QR classroom check-in tokens.

---

### 15. References
1. Node.js v20 LTS Official Documentation — https://nodejs.org/docs/latest-v20.x/api/
2. Express.js 4.x Routing & Error Handling Guide — https://expressjs.com/en/guide/routing.html
3. MongoDB Manual: Aggregation Pipeline & Indexing — https://www.mongodb.com/docs/manual/aggregation/
4. Mongoose v8 Schema Validation & Middleware — https://mongoosejs.com/docs/guide.html
5. Socket.IO v4 Server Authentication & Rooms — https://socket.io/docs/v4/rooms/
