const express = require("express");
const {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  addStudent,
} = require("../controllers/attendanceController.js");

const router = express.Router();

router.get("/unmarked/teacher/:teacherId", getUnmarkedStudents);

router.post("/submit", submitAttendance);

router.get("/weekly-report", getWeeklyReport);

router.post("/students/add", addStudent);

module.exports = router;
