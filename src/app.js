const express = require("express");
const attendanceRoutes = require("./routes/attendanceRoute.js");
const prisma = require("./lib/prisma.js");

const app = express();
app.use(express.json());

app.use(express.static("public"));

app.get("/api/teachers", async (req, res) => {
  try {
    const teachers = await prisma.teacher.findMany();
    res.json(teachers);
  } catch (err) {
    res.status(500).json({ error: "خطأ في جلب الأساتذة" });
  }
});

app.use("/api/attendance", attendanceRoutes);

const PORT = process.env.PORT;
app.listen(PORT, () => {
  console.log(`http://localhost:${PORT}`);
});
