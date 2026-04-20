const express = require("express");
const {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
  updateStudent,
  deleteStudent,
  getStudentsByTeacher,
  exportPDF,
} = require("../controllers/attendanceController.js");

const router = express.Router();

router.get("/unmarked/teacher/:teacherId", getUnmarkedStudents);

router.post("/submit", submitAttendance);

router.get("/weekly-report", getWeeklyReport);

// إضافة طالب
router.post("/add-student", addStudent);

router.get("/students/teacher/:teacherId", getStudentsByTeacher);

// تعديل طالب
router.put("/students/:studentId", updateStudent);

// حذف طالب
router.delete("/students/:studentId", deleteStudent);

// تعديل السطر ليتوافق مع طلبك
router.get("/export-pdf/:teacherId", exportPDF);
module.exports = router;
