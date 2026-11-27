# Database Design & Data Modelling

## 1. Entity-Relationship Overview

The MongoDB database (`campus_management_db`) models university workflows across **7 normalized collections** linked via `ObjectId` references:

```text
User (Admin / Faculty / Student)
 ├── 1:N ──> Section.faculty          (A Faculty member teaches one or more Sections)
 ├── 1:N ──> Enrollment.student       (A Student enrolls in multiple Courses/Sections)
 ├── 1:N ──> Attendance.student       (Each class session attendance entry belongs to one Student)
 ├── 1:N ──> Announcement.author      (Admin/Faculty authors Announcements)
 └── 1:N ──> Notification.recipient   (Targeted alerts & notices stored per User)

Course
 ├── 1:N ──> Section.course           (A Course has multiple Sections: SEC-A, SEC-B, etc.)
 ├── 1:N ──> Enrollment.course        (Tracks course-level uniqueness per Student)
 └── 1:N ──> Attendance.course        (Enables fast course-level attendance aggregation)
```

---

## 2. Collections & Mongoose Schemas

### 2.1 `users` (`src/models/User.js`)
Stores Administrators, Faculty members, and Students in a single collection using role-discriminated fields.
- **Fields:** `name`, `email` (unique), `password` (`select: false`, bcrypt-hashed), `role` (`admin` | `faculty` | `student`), `department`, `rollNumber` (sparse unique for students), `semester`, `batchYear`, `employeeId` (sparse unique for faculty), `designation`, `phone`, `isActive`, `refreshTokens` (`select: false`), `lastLoginAt`.
- **Pre-save Hook:** Automatically hashes modified passwords using `bcryptjs` (10 salt rounds).

### 2.2 `courses` (`src/models/Course.js`)
Represents academic subjects offered by university departments.
- **Fields:** `code` (uppercase unique, e.g., `CSE304`), `title`, `description`, `department`, `credits` (1–6), `semester` (1–10), `minAttendancePercent` (default `75`), `isActive`, `createdBy` (`ref: 'User'`).

### 2.3 `sections` (`src/models/Section.js`)
Links a `Course` to an assigned `Faculty` instructor, classroom, capacity, and weekly schedule for a given `academicTerm`.
- **Fields:** `name` (`SEC-A`), `course` (`ref: 'Course'`), `faculty` (`ref: 'User'`), `academicTerm` (`Odd-2026`), `maxCapacity`, `room`, `schedule` (embedded array of `{ day, startTime, endTime, room }`), `isActive`.

### 2.4 `enrollments` (`src/models/Enrollment.js`)
Many-to-many join entity associating a `Student` with a `Course` and `Section`.
- **Fields:** `student` (`ref: 'User'`), `course` (`ref: 'Course'`), `section` (`ref: 'Section'`), `status` (`active` | `dropped` | `completed`), `enrolledBy` (`ref: 'User'`), `enrolledAt`.

### 2.5 `attendances` (`src/models/Attendance.js`)
Granular per-student, per-session attendance ledger with an embedded immutable `auditTrail`.
- **Fields:** `course`, `section`, `student`, `sessionDate` (`YYYY-MM-DD`), `sessionNumber` (1–6), `topicCovered`, `status` (`present` | `absent` | `late` | `excused`), `markedBy` (`ref: 'User'`), `remarks`, `auditTrail` (embedded array of `{ previousStatus, newStatus, changedBy, reason, changedAt }`).

### 2.6 `announcements` (`src/models/Announcement.js`)
Stores university-wide, course-specific, and section-specific announcements.
- **Fields:** `title`, `content`, `scope` (`university` | `course` | `section`), `priority` (`normal` | `important` | `urgent`), `targetCourse`, `targetSection`, `author` (`ref: 'User'`), `isPinned`.

### 2.7 `notifications` (`src/models/Notification.js`)
Persists automated low-attendance alerts, enrollment confirmations, and targeted announcement alerts.
- **Fields:** `recipient` (`ref: 'User'`), `type`, `title`, `message`, `metadata`, `isRead`.

---

## 3. Database Indexes Implemented

To satisfy and exceed the requirement of at least two meaningful indexes, **12 strategic indexes** are configured across models:

| Collection | Index Definition | Type | Purpose / Query Accelerated |
| :--- | :--- | :--- | :--- |
| `users` | `{ email: 1 }` | Unique | Fast login lookup & duplicate email prevention |
| `users` | `{ rollNumber: 1 }` | Unique, Sparse | Fast student lookup by roll number while allowing nulls on faculty/admin |
| `users` | `{ employeeId: 1 }` | Unique, Sparse | Fast faculty lookup by employee code |
| `users` | `{ role: 1, department: 1 }` | Compound | Directory filtering by role and department |
| `courses` | `{ department: 1, semester: 1 }` | Compound | Filtering curriculum by department & semester |
| `courses` | `{ title: 'text', code: 'text', description: 'text' }` | Text | Keyword search across courses |
| `sections` | `{ course: 1, name: 1, academicTerm: 1 }` | Compound Unique | Prevents duplicate `SEC-A` for the same course & term |
| `enrollments` | `{ student: 1, course: 1 }` | Compound Unique | **Business Rule:** Prevents duplicate student enrollment in the same course |
| `attendances` | `{ student: 1, course: 1, sessionDate: 1, sessionNumber: 1 }` | Compound Unique | **Business Rule:** Prevents duplicate attendance entries for the same class session |
| `attendances` | `{ section: 1, sessionDate: -1 }` | Compound | Fast retrieval of section attendance sheets ordered by latest date |
| `announcements` | `{ scope: 1, createdAt: -1 }` | Compound | Chronological feed sorting by visibility scope |
| `notifications` | `{ recipient: 1, isRead: 1, createdAt: -1 }` | Compound | Unread notification badge counts & inbox queries |

---

## 4. MongoDB Aggregation Pipelines

1. **Low-Attendance Shortage Pipeline (`GET /api/reports/low-attendance`):**  
   `$match` (optional course/section/faculty scope) &rarr; `$group` (by `student + course + section`, summing total & attended sessions via `$cond`) &rarr; `$addFields` (`$round` percentage) &rarr; `$match` (`attendancePercentage < threshold`) &rarr; `$lookup` (`users`, `courses`, `sections`) &rarr; `$project` (computes `shortfallPercent`) &rarr; `$sort`.
2. **Course & Section Enrollment Utilization Pipeline (`GET /api/reports/enrollment-summary`):**  
   `$match` active sections &rarr; correlated `$lookup` on active `enrollments` &rarr; `$lookup` on `courses` & `users` &rarr; `$addFields` (`enrolledStudents`, `utilizationPercent`) &rarr; `$project` (`availableSeats`) &rarr; `$sort`.
3. **Student Subject-Wise Attendance Summary (`GET /api/attendance/my`):**  
   Groups all sessions for the logged-in student per course, joins `courses` metadata, computes `attendancePercentage`, and flags `isShortage` against `minAttendancePercent`.
