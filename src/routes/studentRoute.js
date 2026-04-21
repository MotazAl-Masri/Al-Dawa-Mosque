const express = require("express");
const router = express.Router();
const {
  addStudent,
  getStudentsByTeacher,
  updateStudent,
  deleteStudent,
} = require("../controllers/studentController.js");

// إضافة طالب
router.post("/add-student", addStudent);

router.get("/students/teacher/:teacherId", getStudentsByTeacher);

// تعديل طالب
router.put("/students/:studentId", updateStudent);

// حذف طالب
router.delete("/students/:studentId", deleteStudent);

module.exports = router;
