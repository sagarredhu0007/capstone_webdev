require('dotenv').config();
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedCampusData } = require('../src/utils/seedData');

(async () => {
  try {
    console.log('Connecting to MongoDB to seed Campus Management System...');
    await connectDB();
    const summary = await seedCampusData({ clearExisting: true });

    console.log('\n=== Seed Completed Successfully ===');
    console.log(`Admin    : ${summary.admin.email} (Password: Password@123)`);
    console.log(`Faculty  : ${summary.faculty.map((f) => f.email).join(', ')} (Password: Password@123)`);
    console.log(`Students : ${summary.students.length} enrolled across ${summary.sections.length} sections`);
    console.log(`Courses  : ${summary.courses.map((c) => c.code).join(', ')}\n`);

    await disconnectDB();
    process.exit(0);
  } catch (err) {
    console.error('Seed failed:', err);
    process.exit(1);
  }
})();
