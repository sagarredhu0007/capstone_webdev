const state = {
  user: null,
  accessToken: localStorage.getItem('cms_access') || null,
  refreshToken: localStorage.getItem('cms_refresh') || null,
  socket: null,
  activeTab: null
};

const showToast = (msg, isError = false) => {
  const wrap = document.getElementById('toastContainer');
  const el = document.createElement('div');
  el.className = `toast ${isError ? 'error' : ''}`;
  el.textContent = msg;
  wrap.appendChild(el);
  setTimeout(() => el.remove(), 3800);
};

const logSocketEvent = (eventName, payload) => {
  const feed = document.getElementById('liveEventFeed');
  if (feed.querySelector('.muted')) feed.innerHTML = '';
  const li = document.createElement('li');
  const time = new Date().toLocaleTimeString();
  li.innerHTML = `<strong>[${time}] ${eventName}</strong><br/><span>${
    typeof payload === 'string' ? payload : JSON.stringify(payload)
  }</span>`;
  feed.prepend(li);
};

// Relative URL API helper (never hardcodes localhost so proxied previews work seamlessly)
const apiFetch = async (endpoint, options = {}) => {
  const headers = { 'Content-Type': 'application/json', ...(options.headers || {}) };
  if (state.accessToken) {
    headers.Authorization = `Bearer ${state.accessToken}`;
  }

  const res = await fetch(endpoint, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  const body = contentType.includes('application/json') ? await res.json() : await res.text();

  document.getElementById('apiInspectorMeta').textContent = `${options.method || 'GET'} ${endpoint} -> HTTP ${res.status}`;
  document.getElementById('apiInspectorBody').textContent =
    typeof body === 'string' ? body.slice(0, 1200) : JSON.stringify(body, null, 2);

  if (!res.ok) {
    throw new Error(body?.message || `Request failed with status ${res.status}`);
  }
  return body;
};

const connectSocket = () => {
  if (state.socket) {
    state.socket.disconnect();
  }
  if (!state.accessToken) return;

  const socket = io({
    auth: { token: state.accessToken }
  });

  socket.on('connect', () => {
    document.getElementById('socketDot').className = 'dot online';
    document.getElementById('socketLabel').textContent = 'Socket.IO Live';
  });

  socket.on('socket:connected', (info) => {
    const roomsWrap = document.getElementById('socketRoomsList');
    roomsWrap.innerHTML = (info.rooms || [])
      .map((r) => `<span class="room-chip">${r}</span>`)
      .join('');
    logSocketEvent('socket:connected', `Subscribed to ${info.rooms.length} rooms`);
  });

  socket.on('announcement:new', (data) => {
    showToast(`New ${data.scope} notice: ${data.title}`);
    logSocketEvent('announcement:new', `${data.title} (${data.scope})`);
    if (state.activeTab === 'announcements') renderAnnouncementsTab();
  });

  socket.on('attendance:updated', (data) => {
    showToast(`Attendance Marked: ${data.courseCode} -> ${data.status} (${data.percentage}%)`);
    logSocketEvent('attendance:updated', data);
    if (state.activeTab === 'my-attendance') renderStudentAttendanceTab();
  });

  socket.on('attendance:low-alert', (data) => {
    showToast(`LOW ATTENDANCE: ${data.courseCode} (${data.percentage}%)`, true);
    logSocketEvent('attendance:low-alert', data.message);
  });

  socket.on('enrollment:confirmed', (data) => {
    showToast(`Enrolled in ${data.courseCode} (${data.sectionName})`);
    logSocketEvent('enrollment:confirmed', data);
  });

  socket.on('disconnect', () => {
    document.getElementById('socketDot').className = 'dot offline';
    document.getElementById('socketLabel').textContent = 'Socket Disconnected';
  });

  state.socket = socket;
};

const loginWithCredentials = async (email, password = 'Password@123') => {
  try {
    const res = await apiFetch('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ email, password })
    });
    state.user = res.data.user;
    state.accessToken = res.data.accessToken;
    state.refreshToken = res.data.refreshToken;
    localStorage.setItem('cms_access', state.accessToken);
    localStorage.setItem('cms_refresh', state.refreshToken);

    showToast(`Signed in as ${state.user.name} (${state.user.role})`);
    connectSocket();
    await renderWorkspace();
  } catch (err) {
    showToast(err.message, true);
  }
};

const renderKpis = async () => {
  const kpiGrid = document.getElementById('kpiGrid');
  if (state.user.role === 'student') {
    kpiGrid.classList.add('hidden');
    return;
  }
  try {
    const res = await apiFetch('/api/reports/overview');
    const d = res.data;
    kpiGrid.classList.remove('hidden');
    kpiGrid.innerHTML = `
      <div class="kpi-box"><div class="kpi-val">${d.studentsCount}</div><div class="kpi-lbl">Active Students</div></div>
      <div class="kpi-box"><div class="kpi-val">${d.facultyCount}</div><div class="kpi-lbl">Faculty Members</div></div>
      <div class="kpi-box"><div class="kpi-val">${d.coursesCount}</div><div class="kpi-lbl">Courses Offered</div></div>
      <div class="kpi-box"><div class="kpi-val">${d.sectionsCount}</div><div class="kpi-lbl">Active Sections</div></div>
      <div class="kpi-box"><div class="kpi-val">${d.enrollmentsCount}</div><div class="kpi-lbl">Course Enrollments</div></div>
    `;
  } catch (_) {
    kpiGrid.classList.add('hidden');
  }
};

const getTabsForRole = (role) => {
  if (role === 'admin') {
    return [
      { id: 'reports', label: 'Analytics & Low Attendance' },
      { id: 'courses', label: 'Courses & Sections' },
      { id: 'users', label: 'Users & Enrollments' },
      { id: 'announcements', label: 'Broadcast Announcements' }
    ];
  }
  if (role === 'faculty') {
    return [
      { id: 'mark-attendance', label: 'Mark & Audit Attendance' },
      { id: 'reports', label: 'Section Analytics & CSV' },
      { id: 'announcements', label: 'Course Announcements' }
    ];
  }
  return [
    { id: 'my-attendance', label: 'My Attendance Summary' },
    { id: 'my-courses', label: 'Enrolled Courses & Timetable' },
    { id: 'announcements', label: 'Campus Announcements' }
  ];
};

const renderWorkspace = async () => {
  document.getElementById('authSection').classList.add('hidden');
  document.getElementById('dashboardSection').classList.remove('hidden');
  document.getElementById('activeUserBox').classList.remove('hidden');
  document.getElementById('userNameLabel').textContent = state.user.name;
  document.getElementById('userRoleBadge').textContent = state.user.role;

  await renderKpis();

  const tabs = getTabsForRole(state.user.role);
  const nav = document.getElementById('navTabs');
  nav.innerHTML = tabs
    .map((t, i) => `<button class="tab-btn ${i === 0 ? 'active' : ''}" data-tab="${t.id}">${t.label}</button>`)
    .join('');

  nav.querySelectorAll('.tab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      nav.querySelectorAll('.tab-btn').forEach((b) => b.classList.remove('active'));
      btn.classList.add('active');
      switchTab(btn.dataset.tab);
    });
  });

  switchTab(tabs[0].id);
};

const switchTab = (tabId) => {
  state.activeTab = tabId;
  if (tabId === 'reports') renderReportsTab();
  else if (tabId === 'courses') renderCoursesTab();
  else if (tabId === 'users') renderUsersTab();
  else if (tabId === 'announcements') renderAnnouncementsTab();
  else if (tabId === 'mark-attendance') renderFacultyAttendanceTab();
  else if (tabId === 'my-attendance') renderStudentAttendanceTab();
  else if (tabId === 'my-courses') renderStudentCoursesTab();
};

// TAB 1: Aggregation Reports & CSV Export
const renderReportsTab = async () => {
  const box = document.getElementById('tabContent');
  box.innerHTML = `<p class="muted">Running MongoDB Aggregation Pipelines...</p>`;
  try {
    const [lowRes, enrRes] = await Promise.all([
      apiFetch('/api/reports/low-attendance?threshold=75'),
      apiFetch('/api/reports/enrollment-summary')
    ]);

    box.innerHTML = `
      <div class="section-title-bar">
        <div>
          <h3>Students Below 75% Attendance Threshold (Aggregation Pipeline #1)</h3>
          <p class="muted small">Calculated dynamically across session records in MongoDB.</p>
        </div>
        <button class="btn btn-outline btn-sm" id="downloadCsvBtn">Download Attendance CSV</button>
      </div>
      <table>
        <thead>
          <tr>
            <th>Roll No</th><th>Student</th><th>Course</th><th>Section</th><th>Attended</th><th>Percentage</th><th>Status</th>
          </tr>
        </thead>
        <tbody>
          ${
            lowRes.data.length === 0
              ? `<tr><td colspan="7" class="muted">No students below threshold!</td></tr>`
              : lowRes.data
                  .map(
                    (r) => `
                <tr>
                  <td><code>${r.rollNumber}</code></td>
                  <td>${r.studentName}</td>
                  <td>${r.courseCode}</td>
                  <td>${r.sectionName}</td>
                  <td>${r.attendedSessions}/${r.totalSessions}</td>
                  <td><strong>${r.attendancePercentage}%</strong></td>
                  <td><span class="pill-bad">-${r.shortfallPercent}% Short</span></td>
                </tr>`
                  )
                  .join('')
          }
        </tbody>
      </table>

      <div style="margin-top:26px">
        <h3>Section Enrollment &amp; Seat Utilization Summary (Aggregation Pipeline #2)</h3>
        <table>
          <thead>
            <tr>
              <th>Course</th><th>Section</th><th>Instructor</th><th>Room</th><th>Enrolled / Capacity</th><th>Utilization</th>
            </tr>
          </thead>
          <tbody>
            ${enrRes.data.sectionBreakdown
              .map(
                (s) => `
              <tr>
                <td><strong>${s.courseCode}</strong> &middot; ${s.courseTitle}</td>
                <td>${s.sectionName}</td>
                <td>${s.facultyName}</td>
                <td>${s.room}</td>
                <td>${s.enrolledStudents} / ${s.maxCapacity}</td>
                <td><span class="pill-ok">${s.utilizationPercent}%</span></td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
      </div>
    `;

    document.getElementById('downloadCsvBtn').addEventListener('click', async () => {
      try {
        const csvText = await apiFetch('/api/reports/attendance/export-csv');
        const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
        const url = URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = 'campus_attendance_report.csv';
        a.click();
        URL.revokeObjectURL(url);
        showToast('Attendance CSV report downloaded.');
      } catch (err) {
        showToast(err.message, true);
      }
    });
  } catch (err) {
    box.innerHTML = `<p class="muted">${err.message}</p>`;
  }
};

// TAB 2: Admin Courses & Sections Management
const renderCoursesTab = async () => {
  const box = document.getElementById('tabContent');
  const [coursesRes, sectionsRes, facultyRes] = await Promise.all([
    apiFetch('/api/courses'),
    apiFetch('/api/sections'),
    apiFetch('/api/users?role=faculty')
  ]);

  box.innerHTML = `
    <div class="subbox">
      <h4>Create New Academic Course</h4>
      <form id="createCourseForm" class="form-stack">
        <div class="form-row">
          <div class="form-group"><label>Code</label><input name="code" placeholder="CSE401" required /></div>
          <div class="form-group"><label>Course Title</label><input name="title" placeholder="System Design & Scalability" required /></div>
          <div class="form-group"><label>Department</label><input name="department" value="Computer Science & Engineering" required /></div>
          <div class="form-group"><label>Credits</label><input type="number" name="credits" value="4" min="1" max="6" required /></div>
          <div class="form-group"><label>Semester</label><input type="number" name="semester" value="6" min="1" max="10" required /></div>
        </div>
        <div><button type="submit" class="btn btn-primary btn-sm">Add Course</button></div>
      </form>
    </div>

    <div class="subbox">
      <h4>Assign Faculty &amp; Create Section</h4>
      <form id="createSectionForm" class="form-stack">
        <div class="form-row">
          <div class="form-group">
            <label>Course</label>
            <select name="courseId" required>
              ${coursesRes.data.map((c) => `<option value="${c._id}">${c.code} - ${c.title}</option>`).join('')}
            </select>
          </div>
          <div class="form-group">
            <label>Faculty Member</label>
            <select name="facultyId" required>
              ${facultyRes.data.map((f) => `<option value="${f._id}">${f.name} (${f.employeeId})</option>`).join('')}
            </select>
          </div>
          <div class="form-group"><label>Section Name</label><input name="name" placeholder="SEC-C" required /></div>
          <div class="form-group"><label>Room</label><input name="room" value="LH-301" required /></div>
        </div>
        <div><button type="submit" class="btn btn-primary btn-sm">Create Section</button></div>
      </form>
    </div>

    <h3>Active Sections &amp; Assigned Instructors</h3>
    <table>
      <thead><tr><th>Course</th><th>Section</th><th>Term</th><th>Assigned Faculty</th><th>Room</th><th>Enrolled</th></tr></thead>
      <tbody>
        ${sectionsRes.data
          .map(
            (s) => `
          <tr>
            <td><strong>${s.course?.code}</strong> &middot; ${s.course?.title}</td>
            <td>${s.name}</td>
            <td>${s.academicTerm}</td>
            <td>${s.faculty?.name} <small class="muted">(${s.faculty?.employeeId || ''})</small></td>
            <td>${s.room}</td>
            <td>${s.enrolledCount} / ${s.maxCapacity}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;

  document.getElementById('createCourseForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    fd.credits = Number(fd.credits);
    fd.semester = Number(fd.semester);
    try {
      await apiFetch('/api/courses', { method: 'POST', body: JSON.stringify(fd) });
      showToast(`Course ${fd.code} created.`);
      renderKpis();
      renderCoursesTab();
    } catch (err) {
      showToast(err.message, true);
    }
  });

  document.getElementById('createSectionForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiFetch('/api/sections', { method: 'POST', body: JSON.stringify(fd) });
      showToast(`Section ${fd.name} created.`);
      renderKpis();
      renderCoursesTab();
    } catch (err) {
      showToast(err.message, true);
    }
  });
};

// TAB 3: Admin Users & Student Enrollments
const renderUsersTab = async () => {
  const box = document.getElementById('tabContent');
  const [usersRes, sectionsRes] = await Promise.all([
    apiFetch('/api/users?limit=30'),
    apiFetch('/api/sections')
  ]);

  const studentOptions = usersRes.data
    .filter((u) => u.role === 'student')
    .map((s) => `<option value="${s._id}">${s.name} (${s.rollNumber})</option>`)
    .join('');

  box.innerHTML = `
    <div class="subbox">
      <h4>Enroll Student in Course Section</h4>
      <form id="enrollForm" class="form-row" style="align-items:end">
        <div class="form-group">
          <label>Student</label>
          <select name="studentId" required>${studentOptions}</select>
        </div>
        <div class="form-group">
          <label>Section</label>
          <select name="sectionId" required>
            ${sectionsRes.data
              .map((s) => `<option value="${s._id}">${s.course?.code} (${s.name}) - ${s.faculty?.name}</option>`)
              .join('')}
          </select>
        </div>
        <div><button type="submit" class="btn btn-primary">Enroll Student</button></div>
      </form>
    </div>

    <h3>Campus User Directory (${usersRes.pagination.totalRecords} total)</h3>
    <table>
      <thead><tr><th>Name</th><th>Email</th><th>Role</th><th>ID / Roll No</th><th>Department</th></tr></thead>
      <tbody>
        ${usersRes.data
          .map(
            (u) => `
          <tr>
            <td><strong>${u.name}</strong></td>
            <td>${u.email}</td>
            <td><span class="tag tag-${u.role}">${u.role}</span></td>
            <td><code>${u.rollNumber || u.employeeId || 'ADMIN'}</code></td>
            <td>${u.department}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;

  document.getElementById('enrollForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const fd = Object.fromEntries(new FormData(e.target).entries());
    try {
      await apiFetch('/api/enrollments', { method: 'POST', body: JSON.stringify(fd) });
      showToast('Student enrolled successfully.');
      renderKpis();
    } catch (err) {
      showToast(err.message, true);
    }
  });
};

// TAB 4: Faculty Attendance Marking & Audit Trail Correction
const renderFacultyAttendanceTab = async () => {
  const box = document.getElementById('tabContent');
  const secRes = await apiFetch('/api/sections?myAssigned=true');
  const mySections = secRes.data;

  if (mySections.length === 0) {
    box.innerHTML = `<p class="muted">No sections currently assigned to you.</p>`;
    return;
  }

  const today = new Date().toISOString().slice(0, 10);

  box.innerHTML = `
    <div class="section-title-bar">
      <div>
        <h3>Mark Class Attendance (Assigned Sections Only)</h3>
        <p class="muted small">Submitting triggers <code>EventEmitter</code> low-attendance evaluation &amp; live Socket.IO push.</p>
      </div>
      <select id="facultySectionSelect">
        ${mySections
          .map((s) => `<option value="${s._id}">${s.course.code} - ${s.course.title} (${s.name})</option>`)
          .join('')}
      </select>
    </div>

    <div id="rosterContainer"></div>
    <div id="recentHistoryContainer" style="margin-top:24px"></div>
  `;

  const loadRosterAndHistory = async (sectionId) => {
    const [secDetail, attHistory] = await Promise.all([
      apiFetch(`/api/sections/${sectionId}`),
      apiFetch(`/api/attendance/section/${sectionId}`)
    ]);

    const students = secDetail.data.students;
    document.getElementById('rosterContainer').innerHTML = `
      <form id="markAttForm" class="subbox">
        <div class="form-row" style="margin-bottom:12px">
          <div class="form-group">
            <label>Session Date</label>
            <input type="date" name="sessionDate" value="${today}" required />
          </div>
          <div class="form-group">
            <label>Session #</label>
            <input type="number" name="sessionNumber" value="1" min="1" max="6" required />
          </div>
          <div class="form-group">
            <label>Lecture Topic Covered</label>
            <input type="text" name="topicCovered" placeholder="e.g., REST API Security & Rate Limiting" required />
          </div>
        </div>
        <table>
          <thead><tr><th>Roll No</th><th>Student Name</th><th>Attendance Status</th></tr></thead>
          <tbody>
            ${students
              .map(
                (stu) => `
              <tr>
                <td><code>${stu.rollNumber}</code></td>
                <td>${stu.name}</td>
                <td>
                  <select data-student="${stu._id}" class="stu-status-select">
                    <option value="present">Present</option>
                    <option value="absent">Absent</option>
                    <option value="late">Late</option>
                    <option value="excused">Excused</option>
                  </select>
                </td>
              </tr>`
              )
              .join('')}
          </tbody>
        </table>
        <div style="margin-top:12px">
          <button type="submit" class="btn btn-primary">Submit Session Attendance</button>
        </div>
      </form>
    `;

    document.getElementById('recentHistoryContainer').innerHTML = `
      <h4>Recent Recorded Entries &amp; Audit Trail (Latest 12)</h4>
      <table>
        <thead><tr><th>Date</th><th>Student</th><th>Status</th><th>Audit Trail</th><th>Action</th></tr></thead>
        <tbody>
          ${attHistory.data
            .slice(0, 12)
            .map(
              (r) => `
            <tr>
              <td>${r.sessionDate} (#${r.sessionNumber})</td>
              <td>${r.student?.name} (<code>${r.student?.rollNumber}</code>)</td>
              <td><span class="${r.status === 'absent' ? 'pill-bad' : 'pill-ok'}">${r.status}</span></td>
              <td class="small muted">${
                r.auditTrail?.length
                  ? `${r.auditTrail.length} edit(s): "${r.auditTrail[r.auditTrail.length - 1].reason}"`
                  : 'Original'
              }</td>
              <td>
                <button class="btn btn-xs btn-outline audit-btn" data-id="${r._id}" data-cur="${r.status}">
                  Toggle w/ Audit Reason
                </button>
              </td>
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    `;

    document.getElementById('markAttForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const records = Array.from(document.querySelectorAll('.stu-status-select')).map((sel) => ({
        studentId: sel.dataset.student,
        status: sel.value
      }));
      try {
        await apiFetch('/api/attendance/mark', {
          method: 'POST',
          body: JSON.stringify({
            sectionId,
            sessionDate: fd.get('sessionDate'),
            sessionNumber: Number(fd.get('sessionNumber')),
            topicCovered: fd.get('topicCovered'),
            records
          })
        });
        showToast('Attendance recorded & real-time updates dispatched!');
        loadRosterAndHistory(sectionId);
      } catch (err) {
        showToast(err.message, true);
      }
    });

    document.querySelectorAll('.audit-btn').forEach((btn) => {
      btn.addEventListener('click', async () => {
        const nextStatus = btn.dataset.cur === 'absent' ? 'present' : 'absent';
        const reason = `Verified medical/academic certificate adjustment to ${nextStatus}`;
        try {
          await apiFetch(`/api/attendance/${btn.dataset.id}`, {
            method: 'PATCH',
            body: JSON.stringify({ status: nextStatus, reason })
          });
          showToast(`Updated to '${nextStatus}' with audit log entry.`);
          loadRosterAndHistory(sectionId);
        } catch (err) {
          showToast(err.message, true);
        }
      });
    });
  };

  const selectEl = document.getElementById('facultySectionSelect');
  selectEl.addEventListener('change', () => loadRosterAndHistory(selectEl.value));
  loadRosterAndHistory(mySections[0]._id);
};

// TAB 5: Student Subject-Wise Attendance View
const renderStudentAttendanceTab = async () => {
  const box = document.getElementById('tabContent');
  const res = await apiFetch('/api/attendance/my');
  const { subjectSummaries, recentRecords } = res.data;

  box.innerHTML = `
    <h3>Subject-Wise Attendance Summary</h3>
    <p class="muted small">Minimum university eligibility requirement: 75% per course.</p>
    <table>
      <thead>
        <tr><th>Course</th><th>Attended / Total</th><th>Present</th><th>Late</th><th>Absent</th><th>Percentage</th><th>Standing</th></tr>
      </thead>
      <tbody>
        ${subjectSummaries
          .map(
            (s) => `
          <tr>
            <td><strong>${s.courseCode}</strong> &middot; ${s.courseTitle}</td>
            <td>${s.classesAttended} / ${s.totalClasses}</td>
            <td>${s.presentCount}</td>
            <td>${s.lateCount}</td>
            <td>${s.absentCount}</td>
            <td><strong>${s.attendancePercentage}%</strong></td>
            <td>
              <span class="${s.isShortage ? 'pill-bad' : 'pill-ok'}">
                ${s.isShortage ? `Below ${s.minRequiredPercent}% Shortage` : 'Eligible'}
              </span>
            </td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>

    <h3 style="margin-top:24px">Session-by-Session Attendance Log</h3>
    <table>
      <thead><tr><th>Date</th><th>Course</th><th>Section</th><th>Topic Covered</th><th>Status</th></tr></thead>
      <tbody>
        ${recentRecords
          .slice(0, 15)
          .map(
            (r) => `
          <tr>
            <td>${r.sessionDate}</td>
            <td>${r.course?.code}</td>
            <td>${r.section?.name}</td>
            <td>${r.topicCovered || '-'}</td>
            <td><span class="${r.status === 'absent' ? 'pill-bad' : 'pill-ok'}">${r.status}</span></td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;
};

// TAB 6: Student Enrolled Courses & Timetable
const renderStudentCoursesTab = async () => {
  const box = document.getElementById('tabContent');
  const res = await apiFetch('/api/enrollments/my-courses');

  box.innerHTML = `
    <h3>My Enrolled Courses (${res.count})</h3>
    <table>
      <thead><tr><th>Code</th><th>Course Title</th><th>Credits</th><th>Section &amp; Room</th><th>Instructor</th><th>Weekly Schedule</th></tr></thead>
      <tbody>
        ${res.data
          .map(
            (e) => `
          <tr>
            <td><strong>${e.course?.code}</strong></td>
            <td>${e.course?.title}</td>
            <td>${e.course?.credits}</td>
            <td>${e.section?.name} (${e.section?.room})</td>
            <td>${e.section?.faculty?.name || '-'}</td>
            <td class="small">${(e.section?.schedule || [])
              .map((slot) => `${slot.day} ${slot.startTime}-${slot.endTime}`)
              .join(', ')}</td>
          </tr>`
          )
          .join('')}
      </tbody>
    </table>
  `;
};

// TAB 7: Announcements Feed & Real-Time Publisher
const renderAnnouncementsTab = async () => {
  const box = document.getElementById('tabContent');
  const annRes = await apiFetch('/api/announcements');
  const canPublish = state.user.role === 'admin' || state.user.role === 'faculty';

  let publisherHtml = '';
  if (canPublish) {
    const secRes = await apiFetch(
      state.user.role === 'faculty' ? '/api/sections?myAssigned=true' : '/api/sections'
    );
    const sectionOpts = secRes.data
      .map((s) => `<option value="${s._id}" data-course="${s.course?._id}">${s.course?.code} (${s.name})</option>`)
      .join('');

    publisherHtml = `
      <div class="subbox">
        <h4>Publish Real-Time Announcement (Broadcasts via Socket.IO)</h4>
        <form id="publishAnnForm" class="form-stack">
          <div class="form-row">
            <div class="form-group">
              <label>Title</label>
              <input name="title" placeholder="Mid-Term Viva Room Update" required />
            </div>
            <div class="form-group">
              <label>Target Scope</label>
              <select name="scope" id="annScopeSelect">
                ${state.user.role === 'admin' ? `<option value="university">Entire University</option>` : ''}
                <option value="section">Specific Section</option>
              </select>
            </div>
            <div class="form-group" id="targetSecWrap">
              <label>Target Section</label>
              <select name="targetSectionId">${sectionOpts}</select>
            </div>
            <div class="form-group">
              <label>Priority</label>
              <select name="priority">
                <option value="normal">Normal</option>
                <option value="important">Important</option>
                <option value="urgent">Urgent</option>
              </select>
            </div>
          </div>
          <div class="form-group">
            <label>Message Content</label>
            <textarea name="content" rows="2" placeholder="Write announcement details..." required></textarea>
          </div>
          <div><button type="submit" class="btn btn-primary btn-sm">Publish &amp; Broadcast Live</button></div>
        </form>
      </div>
    `;
  }

  box.innerHTML = `
    ${publisherHtml}
    <h3>Announcements Feed</h3>
    <div style="margin-top:12px">
      ${annRes.data
        .map(
          (a) => `
        <div class="notice-item">
          <div style="display:flex;justify-content:space-between;align-items:center">
            <strong>${a.title}</strong>
            <span class="${a.priority === 'urgent' ? 'pill-bad' : a.priority === 'important' ? 'pill-warn' : 'pill-ok'}">
              ${a.scope.toUpperCase()} &middot; ${a.priority}
            </span>
          </div>
          <p style="margin-top:6px">${a.content}</p>
          <div class="notice-meta">
            <span>By ${a.author?.name || 'Admin'} (${a.author?.role || ''})</span>
            ${a.targetCourse ? `<span>&bull; ${a.targetCourse.code}</span>` : ''}
            ${a.targetSection ? `<span>(${a.targetSection.name})</span>` : ''}
            <span>&bull; ${new Date(a.createdAt).toLocaleString()}</span>
          </div>
        </div>`
        )
        .join('')}
    </div>
  `;

  if (canPublish) {
    document.getElementById('publishAnnForm').addEventListener('submit', async (e) => {
      e.preventDefault();
      const fd = Object.fromEntries(new FormData(e.target).entries());
      if (fd.scope === 'university') delete fd.targetSectionId;
      try {
        await apiFetch('/api/announcements', {
          method: 'POST',
          body: JSON.stringify(fd)
        });
        renderAnnouncementsTab();
      } catch (err) {
        showToast(err.message, true);
      }
    });
  }
};

// Event bindings
document.getElementById('loginForm').addEventListener('submit', (e) => {
  e.preventDefault();
  loginWithCredentials(
    document.getElementById('loginEmail').value,
    document.getElementById('loginPassword').value
  );
});

document.querySelectorAll('.persona-btn, .quick-switch').forEach((btn) => {
  btn.addEventListener('click', () => loginWithCredentials(btn.dataset.email));
});

document.getElementById('refreshJwtBtn').addEventListener('click', async () => {
  try {
    const res = await apiFetch('/api/auth/refresh', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: state.refreshToken })
    });
    state.accessToken = res.data.accessToken;
    state.refreshToken = res.data.refreshToken;
    localStorage.setItem('cms_access', state.accessToken);
    localStorage.setItem('cms_refresh', state.refreshToken);
    connectSocket();
    showToast('JWT Access & Refresh tokens rotated successfully!');
  } catch (err) {
    showToast(err.message, true);
  }
});

document.getElementById('logoutBtn').addEventListener('click', async () => {
  try {
    await apiFetch('/api/auth/logout', {
      method: 'POST',
      body: JSON.stringify({ refreshToken: state.refreshToken })
    });
  } catch (_) {}
  if (state.socket) state.socket.disconnect();
  state.user = null;
  state.accessToken = null;
  state.refreshToken = null;
  localStorage.removeItem('cms_access');
  localStorage.removeItem('cms_refresh');
  document.getElementById('dashboardSection').classList.add('hidden');
  document.getElementById('activeUserBox').classList.add('hidden');
  document.getElementById('authSection').classList.remove('hidden');
  showToast('Logged out and refresh token invalidated.');
});

document.getElementById('clearFeedBtn').addEventListener('click', () => {
  document.getElementById('liveEventFeed').innerHTML = `<li class="muted small">Feed cleared.</li>`;
});

// Restore session on page load if token is still valid
(async () => {
  await apiFetch('/api/health').catch(() => {});
  if (state.accessToken) {
    try {
      const me = await apiFetch('/api/users/me');
      state.user = me.data.user;
      connectSocket();
      await renderWorkspace();
    } catch (_) {
      localStorage.removeItem('cms_access');
    }
  }
})();
