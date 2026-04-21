const express = require("express");
const {
  getUnmarkedStudents,
  submitAttendance,
  getWeeklyReport,
  exportGeneralAttendancePDF,
  exportPDF,
  exportDetailedAttendancePDF,
  exportFullMosqueAttendancePDF,
} = require("../controllers/attendanceController.js");

const router = express.Router();

router.get("/unmarked/teacher/:teacherId", getUnmarkedStudents);

router.post("/submit", submitAttendance);

router.get("/weekly-report", getWeeklyReport);

// تعديل السطر ليتوافق مع طلبك
router.get("/export-pdf/:teacherId", exportPDF);

router.get("/export-general-pdf", exportGeneralAttendancePDF);

router.get("/detailed-attendance/:teacherId", exportDetailedAttendancePDF);

router.get("/full-mosque-attendance", exportFullMosqueAttendancePDF);
module.exports = router;
