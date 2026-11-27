# REST API & Real-Time Socket.IO Documentation

**Base URL:** `http://localhost:5000/api`  
**Authentication Header:** `Authorization: Bearer <accessToken>`  
**Standard Response Envelope:**
```json
{
  "success": true,
  "message": "Optional human-readable summary",
  "data": {}
}
```
**Standard Error Envelope:**
```json
{
  "success": false,
  "message": "Request validation failed",
  "errors": [
    { "field": "email", "message": "Valid email is required" }
  ]
}
```

---

## 1. Authentication (`/api/auth`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/auth/register` | Public | Public | Self-registers a Student account (`role` locked to `student`). Returns user + `accessToken` + `refreshToken`. |
| `POST` | `/api/auth/login` | Public | All | Verifies email & bcrypt password. Issues `accessToken` (30m) + `refreshToken` (7d). |
| `POST` | `/api/auth/refresh` | Public | All | Accepts `{ "refreshToken": "..." }`, verifies against stored whitelist, rotates both tokens. |
| `POST` | `/api/auth/logout` | Bearer | All | Removes the supplied `refreshToken` (or clears all active sessions) from user record. |

---

## 2. Users & Profiles (`/api/users`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/users/me` | Bearer | All | Returns logged-in user's profile and `unreadNotifications` count. |
| `PATCH` | `/api/users/me` | Bearer | All | Updates permitted personal fields (`name`, `phone`). Blocks role/email tampering. |
| `GET` | `/api/users/notifications` | Bearer | All | Lists recent notifications (low-attendance warnings, announcements, enrollments). |
| `PATCH` | `/api/users/notifications/:id/read` | Bearer | All | Marks a notification as read. |
| `GET` | `/api/users` | Bearer | `admin`, `faculty` | Paginated directory (`?role=student&department=...&search=...&page=1&limit=15`). Faculty restricted to student records. |
| `POST` | `/api/users` | Bearer | `admin` | Admin creates `admin`, `faculty` (requires `employeeId`), or `student` (requires `rollNumber`). |
| `GET` | `/api/users/:id` | Bearer | `admin`, `faculty` | Fetches user details by ID. |
| `PATCH` | `/api/users/:id` | Bearer | `admin` | Admin updates user profile, department, semester, or `isActive` status. |
| `DELETE` | `/api/users/:id` | Bearer | `admin` | Deletes user (blocks deleting faculty who still own active sections). |

---

## 3. Courses & Sections (`/api/courses`, `/api/sections`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/courses` | Bearer | All | Paginated course list (`?department=...&semester=5&search=backend`). |
| `GET` | `/api/courses/:id` | Bearer | All | Returns course details along with all sections & assigned instructors. |
| `POST` | `/api/courses` | Bearer | `admin` | Creates a course (`code`, `title`, `department`, `credits`, `semester`, `minAttendancePercent`). |
| `PATCH` | `/api/courses/:id` | Bearer | `admin`, `faculty` | Admin edits all fields; assigned Faculty may update syllabus `description`. |
| `DELETE` | `/api/courses/:id` | Bearer | `admin` | Deletes course if zero active student enrollments exist. |
| `GET` | `/api/sections` | Bearer | All | Lists sections with `enrolledCount` (`?courseId=...&myAssigned=true`). |
| `GET` | `/api/sections/:id` | Bearer | All | Returns section details; includes full student roster for Admin or assigned Faculty. |
| `POST` | `/api/sections` | Bearer | `admin` | Creates section & validates `facultyId` belongs to an active `faculty` user. |
| `PATCH` | `/api/sections/:id` | Bearer | `admin` | Updates capacity, room, schedule, or reassigns faculty. |
| `DELETE` | `/api/sections/:id` | Bearer | `admin` | Deletes empty section. |

---

## 4. Enrollments (`/api/enrollments`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/enrollments` | Bearer | `admin`, `student` | Enrolls student in `sectionId`. Validates seat capacity & prevents duplicate course enrollment (`409`). |
| `GET` | `/api/enrollments/my-courses` | Bearer | `student` | Returns logged-in student's enrolled courses, rooms, faculty, and weekly timetable. |
| `GET` | `/api/enrollments` | Bearer | `admin`, `faculty` | Lists enrollments filtered by `courseId` / `sectionId`. Faculty restricted to own sections. |
| `DELETE` | `/api/enrollments/:id` | Bearer | `admin`, `student` | Drops a student's course enrollment (`status = 'dropped'`). |

---

## 5. Attendance Management (`/api/attendance`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `POST` | `/api/attendance/mark` | Bearer | `admin`, `faculty` | Marks attendance for a section (`sectionId`, `sessionDate`, `sessionNumber`, `topicCovered`, `records[]`). Enforces assigned-faculty ownership & prevents duplicate sessions (`409`). |
| `PATCH` | `/api/attendance/:id` | Bearer | `admin`, `faculty` | Amends attendance within `ATTENDANCE_EDIT_WINDOW_HOURS` (48h) and appends `{ previousStatus, newStatus, changedBy, reason, changedAt }` to `auditTrail`. |
| `GET` | `/api/attendance/my` | Bearer | All | Returns subject-wise total classes, attended classes, attendance %, shortage status, and session history. Blocks students from querying another `studentId` (`403`). |
| `GET` | `/api/attendance/section/:sectionId` | Bearer | `admin`, `faculty` | Retrieves section attendance log & audit history (assigned faculty or admin only). |

---

## 6. Announcements (`/api/announcements`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/announcements` | Bearer | All | Returns role-filtered announcements (university-wide + user's enrolled/assigned courses & sections). |
| `POST` | `/api/announcements` | Bearer | `admin`, `faculty` | Publishes announcement (`scope`: `university` / `course` / `section`) and broadcasts live over Socket.IO. Faculty restricted to assigned courses/sections. |
| `DELETE` | `/api/announcements/:id` | Bearer | `admin`, `faculty` | Deletes announcement (Admin or original author). |

---

## 7. Reports & Analytics (`/api/reports`)

| Method | Endpoint | Auth | Roles | Description |
| :--- | :--- | :--- | :--- | :--- |
| `GET` | `/api/reports/overview` | Bearer | `admin`, `faculty` | Campus KPI counts (active students, faculty, courses, sections, enrollments). |
| `GET` | `/api/reports/low-attendance` | Bearer | `admin`, `faculty` | **Aggregation #1:** Lists students below `?threshold=75` with shortfall %. |
| `GET` | `/api/reports/enrollment-summary` | Bearer | `admin`, `faculty` | **Aggregation #2:** Course-level enrollment counts & section capacity utilization %. |
| `GET` | `/api/reports/attendance-summary` | Bearer | `admin`, `faculty` | **Aggregation #3:** Subject-wise sessions conducted & average attendance %. |
| `GET` | `/api/reports/attendance/export-csv` | Bearer | `admin`, `faculty` | Downloads student-wise attendance report as `text/csv`. |

---

## 8. Real-Time Events (`EventEmitter` & `Socket.IO`)

### Socket.IO Handshake Authentication
Clients connect with their JWT access token:
```js
const socket = io('http://localhost:5000', {
  auth: { token: '<JWT_ACCESS_TOKEN>' }
});
```

### Automatic Room Subscriptions
On connection, `src/socket/index.js` joins the socket into:
- `university` (global campus broadcasts)
- `user:<userId>` (private attendance & enrollment events)
- `role:<role>` (`role:admin`, `role:faculty`, `role:student`)
- `course:<courseId>` and `section:<sectionId>` (based on active student enrollments or faculty section assignments)

### Emitted Server-to-Client Socket Events
| Event Name | Target Room(s) | Triggered By (`EventEmitter`) | Payload Summary |
| :--- | :--- | :--- | :--- |
| `socket:connected` | Connected client | Socket handshake | `{ userId, role, rooms[] }` |
| `announcement:new` | `university` / `course:<id>` / `section:<id>` | `announcement:published` | `{ id, title, content, scope, priority, author, createdAt }` |
| `attendance:updated` | `user:<studentId>` | `attendance:marked` | `{ courseCode, sectionName, sessionDate, status, percentage }` |
| `attendance:low-alert` | `user:<studentId>` | `attendance:marked` (`% < threshold`) | `{ courseCode, percentage, threshold, message }` |
| `enrollment:confirmed` | `user:<studentId>` | `enrollment:created` | `{ courseCode, courseTitle, sectionName }` |
