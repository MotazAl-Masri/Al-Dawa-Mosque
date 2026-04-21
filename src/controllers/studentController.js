const StudentService = require("../services/studentService");
const redisClient = require("../lib/redis");
const prisma = require("../lib/prisma");

const addStudent = async (req, res) => {
  try {
    const student = await StudentService.createStudent(req.body);
    res.json({ message: "تمت إضافة الطالب بنجاح", student });
  } catch (error) {
    res.status(500).json({ error: error.message || "فشل في إضافة الطالب" });
  }
};

const updateStudent = async (req, res) => {
  try {
    const student = await StudentService.updateStudent(
      req.params.studentId,
      req.body,
    );
    res.json({ message: "تم تحديث بيانات الطالب بنجاح", student });
  } catch (error) {
    res.status(500).json({ error: error.message || "فشل في التحديث" });
  }
};

const deleteStudent = async (req, res) => {
  try {
    await StudentService.deleteStudent(req.params.studentId);
    res.json({ message: "تم حذف الطالب نهائياً" });
  } catch (error) {
    res.status(500).json({ error: error.message || "فشل في الحذف" });
  }
};

const getStudentsByTeacher = async (req, res) => {
  const { teacherId } = req.params;
  const cacheKey = `students:teacher:${teacherId}`;

  try {
    const cached = await redisClient.get(cacheKey);
    if (cached) return res.json(JSON.parse(cached));

    const students = await prisma.student.findMany({
      where: { teacherId: parseInt(teacherId) },
    });
    await redisClient.set(cacheKey, JSON.stringify(students), { EX: 600 });
    res.json(students);
  } catch (error) {
    res.status(500).send("خطأ في السيرفر");
  }
};

module.exports = {
  addStudent,
  updateStudent,
  deleteStudent,
  getStudentsByTeacher,
};
