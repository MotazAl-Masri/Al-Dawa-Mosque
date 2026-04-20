const express = require("express");
const {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
  updateStudent,
  deleteStudent,
  getStudentsByTeacher,
} = require("../controllers/attendanceController.js");

const router = express.Router();

router.get("/unmarked/teacher/:teacherId", getUnmarkedStudents);

router.post("/submit", submitAttendance);

router.get("/weekly-report", getWeeklyReport);

// إضافة طالب
router.post("/add-student", addStudent);

// جلب طلاب أستاذ معين (مهم لصفحة الإدارة)
router.get("/students/teacher/:teacherId", getStudentsByTeacher);

// تعديل طالب
router.put("/students/:studentId", updateStudent);

// حذف طالب
router.delete("/students/:studentId", deleteStudent);

module.exports = router;
