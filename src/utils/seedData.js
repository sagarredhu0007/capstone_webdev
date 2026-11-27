const User = require('../models/User');
const Course = require('../models/Course');
const Section = require('../models/Section');
const Enrollment = require('../models/Enrollment');
const Attendance = require('../models/Attendance');
const Announcement = require('../models/Announcement');
const Notification = require('../models/Notification');

const seedCampusData = async ({ clearExisting = true } = {}) => {
  if (clearExisting) {
    await Promise.all([
      Notification.deleteMany({}),
      Announcement.deleteMany({}),
      Attendance.deleteMany({}),
      Enrollment.deleteMany({}),
      Section.deleteMany({}),
      Course.deleteMany({}),
      User.deleteMany({})
    ]);
  } else {
    const count = await User.countDocuments();
    if (count > 0) return null;
  }

  // 1. Administrator Account
  const admin = await User.create({
    name: 'Dr. Rajeshwar Verma',
    email: 'admin@campus.edu.in',
    password: 'Password@123',
    role: 'admin',
    department: 'Academic Administration',
    phone: '+91-9810011200'
  });

  // 2. Faculty Members
  const [facMeera, facArvind, facNeha] = await User.create([
    {
      name: 'Prof. Meera Krishnan',
      email: 'meera.krishnan@campus.edu.in',
      password: 'Password@123',
      role: 'faculty',
      department: 'Computer Science & Engineering',
      employeeId: 'FAC-CSE-101',
      designation: 'Associate Professor',
      phone: '+91-9810022101'
    },
    {
      name: 'Dr. Arvind Deshmukh',
      email: 'arvind.deshmukh@campus.edu.in',
      password: 'Password@123',
      role: 'faculty',
      department: 'Computer Science & Engineering',
      employeeId: 'FAC-CSE-104',
      designation: 'Assistant Professor',
      phone: '+91-9810022104'
    },
    {
      name: 'Dr. Neha Malhotra',
      email: 'neha.malhotra@campus.edu.in',
      password: 'Password@123',
      role: 'faculty',
      department: 'Electronics & Communication',
      employeeId: 'FAC-ECE-202',
      designation: 'Professor',
      phone: '+91-9810022202'
    }
  ]);

  // 3. Students (6 realistic Indian university student profiles)
  const students = await User.create([
    {
      name: 'Aarav Sharma',
      email: 'aarav.sharma@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Computer Science & Engineering',
      rollNumber: '23CSE1001',
      semester: 5,
      batchYear: 2023
    },
    {
      name: 'Diya Nair',
      email: 'diya.nair@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Computer Science & Engineering',
      rollNumber: '23CSE1002',
      semester: 5,
      batchYear: 2023
    },
    {
      name: 'Rohan Kulkarni',
      email: 'rohan.kulkarni@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Computer Science & Engineering',
      rollNumber: '23CSE1003',
      semester: 5,
      batchYear: 2023
    },
    {
      name: 'Ishita Chatterjee',
      email: 'ishita.chatterjee@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Computer Science & Engineering',
      rollNumber: '23CSE1004',
      semester: 5,
      batchYear: 2023
    },
    {
      name: 'Kabir Gill',
      email: 'kabir.gill@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Computer Science & Engineering',
      rollNumber: '23CSE1005',
      semester: 5,
      batchYear: 2023
    },
    {
      name: 'Ananya Tiwari',
      email: 'ananya.tiwari@student.campus.edu.in',
      password: 'Password@123',
      role: 'student',
      department: 'Electronics & Communication',
      rollNumber: '23ECE2001',
      semester: 5,
      batchYear: 2023
    }
  ]);

  // 4. Courses
  const [courseBackend, courseDbms, courseCloud, courseSignals] = await Course.create([
    {
      code: 'CSE304',
      title: 'Backend Development with Node.js & MongoDB',
      description:
        'Covers Node.js runtime, Express MVC APIs, Mongoose data modelling, aggregation pipelines, RBAC security, and Socket.IO real-time systems.',
      department: 'Computer Science & Engineering',
      credits: 4,
      semester: 5,
      minAttendancePercent: 75,
      createdBy: admin._id
    },
    {
      code: 'CSE302',
      title: 'Database Management Systems',
      description:
        'Relational & NoSQL data modelling, indexing strategies, query optimization, transactions, and concurrency control.',
      department: 'Computer Science & Engineering',
      credits: 4,
      semester: 5,
      minAttendancePercent: 75,
      createdBy: admin._id
    },
    {
      code: 'CSE311',
      title: 'Distributed & Cloud Computing',
      description:
        'Containerization, distributed consensus, horizontal scaling, load balancing, and resilient service design.',
      department: 'Computer Science & Engineering',
      credits: 3,
      semester: 5,
      minAttendancePercent: 75,
      createdBy: admin._id
    },
    {
      code: 'ECE305',
      title: 'Embedded IoT Systems',
      description:
        'Microcontroller interfacing, MQTT telemetry protocols, edge gateway architecture, and sensor networks.',
      department: 'Electronics & Communication',
      credits: 3,
      semester: 5,
      minAttendancePercent: 75,
      createdBy: admin._id
    }
  ]);

  // 5. Sections & Faculty Assignments
  const [secBackendA, secBackendB, secDbmsA, secCloudA, secIotA] = await Section.create([
    {
      name: 'SEC-A',
      course: courseBackend._id,
      faculty: facMeera._id,
      academicTerm: 'Odd-2026',
      maxCapacity: 40,
      room: 'AB1-Lab-302',
      schedule: [
        { day: 'Monday', startTime: '09:30', endTime: '10:30', room: 'AB1-Lab-302' },
        { day: 'Wednesday', startTime: '11:00', endTime: '12:00', room: 'AB1-Lab-302' },
        { day: 'Friday', startTime: '14:00', endTime: '15:30', room: 'AB1-Lab-302' }
      ]
    },
    {
      name: 'SEC-B',
      course: courseBackend._id,
      faculty: facArvind._id,
      academicTerm: 'Odd-2026',
      maxCapacity: 40,
      room: 'AB1-Lab-304',
      schedule: [
        { day: 'Tuesday', startTime: '10:30', endTime: '11:30', room: 'AB1-Lab-304' },
        { day: 'Thursday', startTime: '14:00', endTime: '15:00', room: 'AB1-Lab-304' }
      ]
    },
    {
      name: 'SEC-A',
      course: courseDbms._id,
      faculty: facArvind._id,
      academicTerm: 'Odd-2026',
      maxCapacity: 50,
      room: 'LH-204',
      schedule: [
        { day: 'Monday', startTime: '11:00', endTime: '12:00', room: 'LH-204' },
        { day: 'Thursday', startTime: '09:30', endTime: '10:30', room: 'LH-204' }
      ]
    },
    {
      name: 'SEC-A',
      course: courseCloud._id,
      faculty: facMeera._id,
      academicTerm: 'Odd-2026',
      maxCapacity: 45,
      room: 'LH-208',
      schedule: [
        { day: 'Tuesday', startTime: '09:30', endTime: '10:30', room: 'LH-208' },
        { day: 'Friday', startTime: '10:30', endTime: '11:30', room: 'LH-208' }
      ]
    },
    {
      name: 'SEC-A',
      course: courseSignals._id,
      faculty: facNeha._id,
      academicTerm: 'Odd-2026',
      maxCapacity: 35,
      room: 'ECE-Lab-105',
      schedule: [{ day: 'Wednesday', startTime: '09:30', endTime: '11:00', room: 'ECE-Lab-105' }]
    }
  ]);

  const [aarav, diya, rohan, ishita, kabir, ananya] = students;

  // 6. Enrollments
  await Enrollment.create([
    // CSE304 SEC-A (4 students)
    { student: aarav._id, course: courseBackend._id, section: secBackendA._id, enrolledBy: admin._id },
    { student: diya._id, course: courseBackend._id, section: secBackendA._id, enrolledBy: admin._id },
    { student: rohan._id, course: courseBackend._id, section: secBackendA._id, enrolledBy: admin._id },
    { student: ishita._id, course: courseBackend._id, section: secBackendA._id, enrolledBy: admin._id },
    // CSE304 SEC-B (1 student)
    { student: kabir._id, course: courseBackend._id, section: secBackendB._id, enrolledBy: admin._id },
    // CSE302 SEC-A (4 students)
    { student: aarav._id, course: courseDbms._id, section: secDbmsA._id, enrolledBy: admin._id },
    { student: diya._id, course: courseDbms._id, section: secDbmsA._id, enrolledBy: admin._id },
    { student: rohan._id, course: courseDbms._id, section: secDbmsA._id, enrolledBy: admin._id },
    { student: kabir._id, course: courseDbms._id, section: secDbmsA._id, enrolledBy: admin._id },
    // CSE311 SEC-A (3 students)
    { student: aarav._id, course: courseCloud._id, section: secCloudA._id, enrolledBy: admin._id },
    { student: ishita._id, course: courseCloud._id, section: secCloudA._id, enrolledBy: admin._id },
    { student: kabir._id, course: courseCloud._id, section: secCloudA._id, enrolledBy: admin._id },
    // ECE305 SEC-A
    { student: ananya._id, course: courseSignals._id, section: secIotA._id, enrolledBy: admin._id }
  ]);

  // 7. Seed 6 past sessions for CSE304 SEC-A so aggregation & low-attendance reports have rich realistic data
  // Aarav: 5/6 (83.33%), Diya: 6/6 (100%), Rohan: 3/6 (50% -> shortage!), Ishita: 4/6 (66.67% -> shortage!)
  const backendDates = [
    { date: '2026-11-04', topic: 'Node.js Event Loop & Core Modules' },
    { date: '2026-11-09', topic: 'Express Middleware & MVC Routing' },
    { date: '2026-11-11', topic: 'Mongoose Schemas & Compound Indexes' },
    { date: '2026-11-16', topic: 'MongoDB Aggregation Pipelines' },
    { date: '2026-11-18', topic: 'JWT Access/Refresh Token Rotation & RBAC' },
    { date: '2026-11-23', topic: 'EventEmitter & Socket.IO Rooms' }
  ];

  const statusMatrix = {
    [aarav._id]: ['present', 'present', 'late', 'present', 'absent', 'present'],
    [diya._id]: ['present', 'present', 'present', 'present', 'present', 'present'],
    [rohan._id]: ['present', 'absent', 'absent', 'present', 'absent', 'present'],
    [ishita._id]: ['present', 'present', 'absent', 'absent', 'present', 'present']
  };

  const attendanceDocs = [];
  backendDates.forEach((session, idx) => {
    [aarav, diya, rohan, ishita].forEach((stu) => {
      const st = statusMatrix[stu._id][idx];
      const doc = {
        course: courseBackend._id,
        section: secBackendA._id,
        student: stu._id,
        sessionDate: session.date,
        sessionNumber: 1,
        topicCovered: session.topic,
        status: st,
        markedBy: facMeera._id,
        remarks: st === 'late' ? 'Arrived 10 mins late due to lab quiz' : ''
      };
      // Include one sample audit trail record on Rohan's 4th class to showcase audit history
      if (String(stu._id) === String(rohan._id) && idx === 3) {
        doc.auditTrail = [
          {
            previousStatus: 'absent',
            newStatus: 'present',
            changedBy: facMeera._id,
            reason: 'Represented university coding club with approved duty leave slip',
            changedAt: new Date('2026-11-17T10:15:00Z')
          }
        ];
      }
      attendanceDocs.push(doc);
    });
  });

  // Also add 4 sessions for CSE302 SEC-A
  const dbmsDates = ['2026-11-05', '2026-11-12', '2026-11-19', '2026-11-24'];
  const dbmsMatrix = {
    [aarav._id]: ['present', 'present', 'present', 'present'],
    [diya._id]: ['present', 'present', 'excused', 'present'],
    [rohan._id]: ['absent', 'present', 'absent', 'present'],
    [kabir._id]: ['present', 'absent', 'absent', 'absent'] // 25% shortage
  };

  dbmsDates.forEach((date, idx) => {
    [aarav, diya, rohan, kabir].forEach((stu) => {
      attendanceDocs.push({
        course: courseDbms._id,
        section: secDbmsA._id,
        student: stu._id,
        sessionDate: date,
        sessionNumber: 1,
        topicCovered: `DBMS Lecture #${idx + 1}`,
        status: dbmsMatrix[stu._id][idx],
        markedBy: facArvind._id
      });
    });
  });

  await Attendance.insertMany(attendanceDocs);

  // 8. Announcements (University-wide, Course-scoped, and Section-scoped)
  await Announcement.create([
    {
      title: 'End-Semester Practical Viva & Capstone Evaluation Schedule (Odd-2026)',
      content:
        'All 5th-semester B.Tech departments will conduct Capstone backend evaluations between December 7 and December 11, 2026. Ensure minimum 75% attendance eligibility prior to hall-ticket generation.',
      scope: 'university',
      priority: 'important',
      author: admin._id,
      isPinned: true
    },
    {
      title: 'CSE304 Milestone 4 Submission: Aggregation & Socket.IO Demo',
      content:
        'Please push your Postman test collections and ensure your .env.example is up to date before Friday lab evaluation.',
      scope: 'course',
      priority: 'normal',
      targetCourse: courseBackend._id,
      author: facMeera._id
    },
    {
      title: 'Extra Lab Doubt Session for SEC-A in AB1-Lab-302',
      content:
        'Students of CSE304 SEC-A who want code review feedback on JWT refresh token rotation can join tomorrow at 4:00 PM.',
      scope: 'section',
      priority: 'normal',
      targetCourse: courseBackend._id,
      targetSection: secBackendA._id,
      author: facMeera._id
    }
  ]);

  // 9. Sample low-attendance notifications for Rohan & Ishita
  await Notification.create([
    {
      recipient: rohan._id,
      type: 'LOW_ATTENDANCE_ALERT',
      title: 'Low Attendance Warning: CSE304',
      message:
        'Your attendance in CSE304 (Backend Development with Node.js & MongoDB) is 50%, below the required 75%.',
      metadata: { courseCode: 'CSE304', percentage: 50, threshold: 75 }
    },
    {
      recipient: ishita._id,
      type: 'LOW_ATTENDANCE_ALERT',
      title: 'Low Attendance Warning: CSE304',
      message:
        'Your attendance in CSE304 (Backend Development with Node.js & MongoDB) is 66.67%, below the required 75%.',
      metadata: { courseCode: 'CSE304', percentage: 66.67, threshold: 75 }
    }
  ]);

  return {
    admin,
    faculty: [facMeera, facArvind, facNeha],
    students,
    courses: [courseBackend, courseDbms, courseCloud, courseSignals],
    sections: [secBackendA, secBackendB, secDbmsA, secCloudA, secIotA]
  };
};

module.exports = { seedCampusData };
