/**
 * Automated End-to-End API & Business-Rule Verification Suite
 * Exercises all 7 required test categories from the Capstone Assignment PDF:
 *  1. Successful requests with valid input (Auth, CRUD, Attendance, Announcements, Aggregations, CSV)
 *  2. Validation failure with missing/invalid fields (400)
 *  3. Request for non-existent resource (404)
 *  4. Request without valid authentication token (401)
 *  5. Request by authenticated user with insufficient role permissions (403)
 *  6. Duplicate / conflicting request (409 duplicate enrollment & duplicate attendance session)
 *  7. Project-specific boundary & business rules (Faculty marking unassigned section, Student viewing peer attendance, Audit-trail correction)
 */

require('dotenv').config();
const http = require('http');
const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const { initSocket } = require('../src/socket');
const { seedCampusData } = require('../src/utils/seedData');
require('../src/events/campusEvents');

let baseUrl = '';
let passed = 0;
let failed = 0;

const assertTest = (name, condition, detail = '') => {
  if (condition) {
    passed++;
    console.log(`  [PASS] ${name}`);
  } else {
    failed++;
    console.error(`  [FAIL] ${name} ${detail ? '-> ' + detail : ''}`);
  }
};

const reqJson = async (method, path, token = null, body = null) => {
  const headers = { 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;

  const res = await fetch(`${baseUrl}${path}`, {
    method,
    headers,
    body: body ? JSON.stringify(body) : undefined
  });

  const ct = res.headers.get('content-type') || '';
  const data = ct.includes('application/json') ? await res.json() : await res.text();
  return { status: res.status, data };
};

(async () => {
  process.env.NODE_ENV = 'test';
  await connectDB();
  const seeded = await seedCampusData({ clearExisting: true });

  const server = http.createServer(app);
  initSocket(server);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const { port } = server.address();
  baseUrl = `http://127.0.0.1:${port}`;

  console.log(`\nRunning Capstone API Test Suite against ${baseUrl}...\n`);

  try {
    // 1. Health Check
    const health = await reqJson('GET', '/api/health');
    assertTest('GET /api/health returns 200 operational', health.status === 200 && health.data.success === true);

    // 2. Unauthenticated request blocked (401)
    const unauth = await reqJson('GET', '/api/courses');
    assertTest('Unauthenticated request to protected route returns 401', unauth.status === 401);

    // 3. Validation failure on login/register (400)
    const badReg = await reqJson('POST', '/api/auth/register', null, {
      name: 'A',
      email: 'not-an-email',
      password: '123'
    });
    assertTest('Invalid registration payload returns 400 with field errors', badReg.status === 400 && Array.isArray(badReg.data.errors));

    // 4. Login as Admin, Faculty (Meera & Arvind), and Student (Aarav & Rohan)
    const adminLogin = await reqJson('POST', '/api/auth/login', null, {
      email: 'admin@campus.edu.in',
      password: 'Password@123'
    });
    assertTest('Admin login succeeds & issues accessToken + refreshToken', adminLogin.status === 200 && Boolean(adminLogin.data.data.accessToken));
    const adminToken = adminLogin.data.data.accessToken;
    const adminRefresh = adminLogin.data.data.refreshToken;

    const facMeeraLogin = await reqJson('POST', '/api/auth/login', null, {
      email: 'meera.krishnan@campus.edu.in',
      password: 'Password@123'
    });
    const meeraToken = facMeeraLogin.data.data.accessToken;

    const facArvindLogin = await reqJson('POST', '/api/auth/login', null, {
      email: 'arvind.deshmukh@campus.edu.in',
      password: 'Password@123'
    });
    const arvindToken = facArvindLogin.data.data.accessToken;

    const stuAaravLogin = await reqJson('POST', '/api/auth/login', null, {
      email: 'aarav.sharma@student.campus.edu.in',
      password: 'Password@123'
    });
    const aaravToken = stuAaravLogin.data.data.accessToken;

    // 5. Refresh Token rotation
    const refreshed = await reqJson('POST', '/api/auth/refresh', null, { refreshToken: adminRefresh });
    assertTest('POST /api/auth/refresh rotates JWT token pair (200)', refreshed.status === 200 && Boolean(refreshed.data.data.accessToken));

    // 6. RBAC Forbidden check: Student attempting to create a Course (403)
    const stuCreateCourse = await reqJson('POST', '/api/courses', aaravToken, {
      code: 'CSE999',
      title: 'Unauthorized Course',
      department: 'CSE',
      credits: 3,
      semester: 5
    });
    assertTest('RBAC blocks Student from creating a course (403)', stuCreateCourse.status === 403);

    // 7. Admin creates a new Course (201)
    const newCourse = await reqJson('POST', '/api/courses', adminToken, {
      code: 'CSE320',
      title: 'Information Security & Cryptography',
      department: 'Computer Science & Engineering',
      credits: 4,
      semester: 5
    });
    assertTest('Admin creates new course CSE320 (201)', newCourse.status === 201);

    // 8. Non-existent resource lookup returns 404
    const missingCourse = await reqJson('GET', '/api/courses/65f000000000000000000099', adminToken);
    assertTest('Non-existent Mongo ID returns 404 Not Found', missingCourse.status === 404);

    // 9. Duplicate enrollment prevention (409)
    const secBackendA = seeded.sections[0];
    const dupEnroll = await reqJson('POST', '/api/enrollments', aaravToken, {
      sectionId: String(secBackendA._id)
    });
    assertTest('Duplicate course enrollment prevented with 409 Conflict', dupEnroll.status === 409);

    // 10. Business Rule: Faculty cannot mark attendance for a section assigned to another faculty (403)
    const wrongFacMark = await reqJson('POST', '/api/attendance/mark', arvindToken, {
      sectionId: String(secBackendA._id),
      sessionDate: '2026-11-26',
      records: [{ studentId: String(seeded.students[0]._id), status: 'present' }]
    });
    assertTest('Faculty blocked from marking unassigned section attendance (403)', wrongFacMark.status === 403);

    // 11. Authorized Faculty marks attendance for assigned section (201)
    const validMark = await reqJson('POST', '/api/attendance/mark', meeraToken, {
      sectionId: String(secBackendA._id),
      sessionDate: '2026-11-26',
      sessionNumber: 1,
      topicCovered: 'Capstone Viva Readiness & Load Testing',
      records: [
        { studentId: String(seeded.students[0]._id), status: 'present' },
        { studentId: String(seeded.students[1]._id), status: 'present' },
        { studentId: String(seeded.students[2]._id), status: 'absent' },
        { studentId: String(seeded.students[3]._id), status: 'present' }
      ]
    });
    assertTest('Assigned Faculty marks session attendance (201)', validMark.status === 201 && validMark.data.count === 4);

    // 12. Duplicate attendance session on same date prevented (409)
    const dupMark = await reqJson('POST', '/api/attendance/mark', meeraToken, {
      sectionId: String(secBackendA._id),
      sessionDate: '2026-11-26',
      sessionNumber: 1,
      records: [{ studentId: String(seeded.students[0]._id), status: 'present' }]
    });
    assertTest('Duplicate session attendance prevented with 409 Conflict', dupMark.status === 409);

    // 13. Attendance correction appends auditTrail record (200)
    const targetRecordId = validMark.data.data[2]._id; // Rohan's absent entry
    const corrected = await reqJson('PATCH', `/api/attendance/${targetRecordId}`, meeraToken, {
      status: 'present',
      reason: 'Approved inter-college hackathon participation letter'
    });
    assertTest(
      'Attendance correction succeeds & appends immutable auditTrail entry',
      corrected.status === 200 && corrected.data.data.auditTrail.length === 1
    );

    // 14. Business Rule: Student blocked from viewing another student's attendance (403)
    const snooping = await reqJson(
      'GET',
      `/api/attendance/my?studentId=${seeded.students[2]._id}`,
      aaravToken
    );
    assertTest("Student blocked from viewing another student's private attendance (403)", snooping.status === 403);

    // 15. Student views own subject-wise attendance summary (200)
    const ownAtt = await reqJson('GET', '/api/attendance/my', aaravToken);
    assertTest(
      'Student retrieves own subject-wise attendance percentages (200)',
      ownAtt.status === 200 && ownAtt.data.data.subjectSummaries.length >= 2
    );

    // 16. Aggregation Pipeline #1: Low-attendance shortage report
    const lowReport = await reqJson('GET', '/api/reports/low-attendance?threshold=75', adminToken);
    assertTest(
      'Aggregation Pipeline #1 returns students below 75% threshold',
      lowReport.status === 200 && lowReport.data.count >= 2
    );

    // 17. Aggregation Pipeline #2: Course & Section enrollment summary
    const enrollSummary = await reqJson('GET', '/api/reports/enrollment-summary', adminToken);
    assertTest(
      'Aggregation Pipeline #2 returns course totals & section seat utilization',
      enrollSummary.status === 200 && enrollSummary.data.data.sectionBreakdown.length >= 5
    );

    // 18. CSV Attendance Export
    const csvExport = await reqJson('GET', '/api/reports/attendance/export-csv', adminToken);
    assertTest(
      'GET /api/reports/attendance/export-csv generates downloadable CSV',
      csvExport.status === 200 && typeof csvExport.data === 'string' && csvExport.data.includes('Roll Number,Student Name')
    );

    // 19. Faculty blocked from publishing university-wide announcement (403), succeeds on section scope (201)
    const facUnivNotice = await reqJson('POST', '/api/announcements', meeraToken, {
      title: 'Global Holiday',
      content: 'Testing scope restriction',
      scope: 'university'
    });
    assertTest('Faculty blocked from university-wide announcement scope (403)', facUnivNotice.status === 403);

    const facSecNotice = await reqJson('POST', '/api/announcements', meeraToken, {
      title: 'Lab Quiz #3 Marks Uploaded',
      content: 'Check your scores before Friday.',
      scope: 'section',
      targetSectionId: String(secBackendA._id)
    });
    assertTest('Faculty publishes section-scoped announcement (201)', facSecNotice.status === 201);

    // Give async EventEmitter listeners 150ms to flush before closing test DB
    await new Promise((r) => setTimeout(r, 150));

    console.log(`\n==================================================`);
    console.log(` Test Results: ${passed} Passed | ${failed} Failed`);
    console.log(`==================================================\n`);
  } finally {
    server.close();
    await disconnectDB();
    process.exit(failed > 0 ? 1 : 0);
  }
})();
